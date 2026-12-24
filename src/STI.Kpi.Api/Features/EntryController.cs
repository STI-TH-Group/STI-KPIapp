using System.Security.Cryptography;
using Dapper;
using Microsoft.AspNetCore.Mvc;
using MySqlConnector;
using STI.Kpi.Api.Auth;
using STI.Kpi.Api.Common;
using STI.Kpi.Api.Features.Scoring;

namespace STI.Kpi.Api.Features;

public record EntryItem(long KpiId, decimal? Value, bool? IsPass, string? Comment);
public record EntryBody(string Unit, int Month, List<EntryItem>? Items, bool Submit);

[Route("api")]
public class EntryController(Db db, CallerAccessor caller, AppClock clock, IConfiguration cfg, IWebHostEnvironment env) : KpiControllerBase(db, caller, clock)
{
    private const long MaxBytes = 10 * 1024 * 1024;

    [HttpGet("entries")]
    public async Task<IActionResult> Get(int? cycle, string unit, int month)
    {
        var me = await Me();
        await using var c = await Db.Open();
        var d = await CycleData.Load(c, cycle);
        var u = d.UnitOf(unit);
        d.DemandRead(me, u);
        var p = d.MonthOrThrow(month);
        var files = (await c.QueryAsync<(long Id, string Name, long Kpi)>("""
            SELECT f.id, f.file_name, a.kpi_id FROM attachment f JOIN kpi_actual a ON a.id = f.owner_id
            WHERE f.owner_type = 'actual' AND f.is_active = 1 AND a.period_id = @id ORDER BY f.id
            """, new { id = p.Id })).ToLookup(f => f.Kpi);
        var sent = d.Sent.Contains((u.Id, p.Id));
        var open = p.Status == "open" && !sent;
        return Done(new
        {
            unit = u.Code, month, status = p.Status, sent, due = p.EntryDueOn?.ToString("yyyy-MM-dd"),
            canEnter = me.CanEnterUnit(u.Id), editable = open && me.CanEnterUnit(u.Id),
            rows = d.Kpis.Where(k => k.OrgUnitId == u.Id && d.Collects(k, month)).Select(k =>
            {
                var a = d.Result(k, month, includeDraft: true);
                d.Actuals.TryGetValue((k.Id, p.Id), out var raw);
                var t = d.TargetIn(k, month);
                return new
                {
                    k.Id, k.Code, th = k.NameTh, en = k.Name, k.Unit, k.Direction, k.Source, target = t?.For(month), t?.TargetLow, t?.TargetHigh,
                    hasMilestones = t?.Milestones != null, previous = month > 1 ? d.Result(k, month - 1)?.Number : null,
                    value = a?.Number, a?.Achievement, a?.Rag, comment = raw?.Comment, enteredBy = raw?.EnteredBy,
                    editable = open && me.CanEnterKpi(k.Id, u.Id), files = files[k.Id].Select(f => new { f.Id, f.Name })
                };
            }),
            teams = d.Units.Where(x => x.Level == "team" && d.Kpis.Any(k => k.OrgUnitId == x.Id && d.Collects(k, month))).Select(x => new { x.Code, sent = d.Sent.Contains((x.Id, p.Id)) })
        });
    }

    /// <summary>Saves a draft, or saves and sends the month. All or nothing.</summary>
    [HttpPut("entries")]
    public async Task<IActionResult> Put(EntryBody b, int? cycle)
    {
        var me = await Me();
        await Db.Tx(async (c, tx) =>
        {
            var d = await CycleData.Load(c, cycle, tx);
            var u = d.UnitOf(b.Unit);
            if (!me.CanEnterUnit(u.Id)) throw ApiException.Forbidden("คุณไม่ได้เป็นผู้บันทึกข้อมูลของหน่วยงานนี้", "You do not enter results for this unit.");
            var p = d.MonthOrThrow(b.Month);
            await LockOpen(c, tx, u.Id, p.Id);
            var errs = new Dictionary<string, string>();
            foreach (var it in b.Items ?? [])
            {
                var k = d.Kpis.FirstOrDefault(x => x.Id == it.KpiId && x.OrgUnitId == u.Id && d.Collects(x, b.Month)) ?? throw ApiException.NotFound("ไม่พบ KPI นี้ในหน่วยงาน", "This KPI does not belong to the unit.");
                if (!me.CanEnterKpi(k.Id, u.Id)) throw ApiException.Forbidden($"คุณไม่ได้รับมอบหมายให้กรอก {k.Code}", $"You are not assigned to enter {k.Code}.");
                if (it.Comment?.Length > 4000) errs[$"{k.Code}.comment"] = T("ความเห็นยาวเกิน 4,000 ตัวอักษร", "The comment is longer than 4,000 characters");
                if (it.Value is { } big && Math.Abs(big) >= 100_000_000_000_000m) { errs[$"{k.Code}.value"] = T("ตัวเลขใหญ่เกินไป", "The number is too large"); continue; }
                d.Actuals.TryGetValue((k.Id, p.Id), out var old);
                var erp = k.Source == "erp";
                decimal? value = erp ? old?.Value : k.Direction == "pass" ? null : it.Value is { } raw ? Math.Round(raw, 4) : null;
                bool? pass = erp ? old?.IsPass : k.Direction == "pass" ? it.IsPass ?? (it.Value is { } n ? n >= 1 : null) : null;
                var comment = string.IsNullOrWhiteSpace(it.Comment) ? null : it.Comment.Trim();
                if (old == null && value == null && pass == null && comment == null) continue;
                if (old != null && old.Value == value && old.IsPass == pass && old.Comment == comment) continue;
                var now = await Save(c, tx, d, k, p, value, pass, comment, erp ? "erp" : k.Source, me.Username, Clock.Now);
                await Log(c, tx, me, "update", "kpi_actual", $"{k.Id}/{p.Id}", $"บันทึกผล {k.Code} เดือน {b.Month}/{d.Cycle.Year}",
                    old == null ? null : new { old.Value, old.IsPass, old.Comment }, new { now.Value, now.IsPass, now.Comment });
                d.Actuals[(k.Id, p.Id)] = now;
            }
            if (b.Submit)
            {
                foreach (var k in d.Kpis.Where(k => k.OrgUnitId == u.Id && d.Collects(k, b.Month)))
                {
                    d.Actuals.TryGetValue((k.Id, p.Id), out var a);
                    var name = T(k.NameTh, k.Name);
                    if (a?.Number == null) { if (k.Source != "erp") errs[$"{k.Code}.value"] = $"{name}: " + T("ยังไม่ได้กรอกผล", "result missing"); }
                    else if (a.Rag is "amber" or "red" && string.IsNullOrWhiteSpace(a.Comment)) errs[$"{k.Code}.comment"] = $"{name}: " + T("ผลต่ำกว่าเป้า ใส่สาเหตุและสิ่งที่จะทำ", "below target, add the cause and next step");
                }
            }
            if (errs.Count > 0) throw ApiException.Bad(b.Submit ? "ยังส่งไม่ได้" : "ยังบันทึกไม่ได้", b.Submit ? "Not sent yet" : "Not saved yet", errs);
            if (b.Submit)
            {
                await c.ExecuteAsync("""
                    INSERT INTO entry_submission (org_unit_id, period_id, submitted_by, submitted_at, created_by) VALUES (@u, @p, @by, @at, @by)
                    ON DUPLICATE KEY UPDATE submitted_by = @by, submitted_at = @at, is_active = 1, updated_by = @by
                    """, new { u = u.Id, p = p.Id, by = me.Username, at = Clock.Now }, tx);
                await Log(c, tx, me, "submit", "entry", $"{u.Id}/{p.Id}", $"ส่งผลเดือน {b.Month}/{d.Cycle.Year} {u.NameTh}");
            }
        });
        return Done(null, b.Submit ? T("ส่งผลแล้ว กระดานภาพรวมอัปเดตแล้ว", "Sent. The company board is updated.") : T("บันทึกร่างแล้ว ยังไม่ได้ส่ง", "Draft saved, not sent yet."));
    }

    /// <summary>Holds the period row and refuses the write when the month is not open or the unit has already sent it.</summary>
    private static async Task LockOpen(MySqlConnection c, MySqlTransaction tx, long unitId, long periodId)
    {
        var status = await c.ExecuteScalarAsync<string>("SELECT status FROM period WHERE id = @periodId FOR UPDATE", new { periodId }, tx);
        if (status != "open") throw ApiException.Conflict("เดือนนี้ปิดรับข้อมูลแล้ว หรือยังไม่เปิด", "This month is not open for results.");
        if (await c.ExecuteScalarAsync<int>("SELECT COUNT(*) FROM entry_submission WHERE org_unit_id = @unitId AND period_id = @periodId AND is_active = 1 FOR UPDATE", new { unitId, periodId }, tx) > 0)
            throw ApiException.Conflict("ส่งผลเดือนนี้แล้ว หากต้องแก้ไข ให้ขอเปิดใหม่จาก HR", "This month has been sent. To change it, ask HR to reopen it.");
    }

    /// <summary>The only place a result is written: achievement and colour are always stored with it.</summary>
    public static async Task<ActualRow> Save(MySqlConnection c, MySqlTransaction tx, CycleData d, KpiRow k, PeriodRow p, decimal? value, bool? pass, string? comment, string source, string user, DateTime at)
    {
        var t = d.TargetIn(k, p.Seq);
        var ach = ScoringService.Achievement(k.Direction, value ?? (pass is { } x ? (x ? 1 : 0) : null), t?.For(p.Seq), t?.TargetLow, t?.TargetHigh, d.Rules);
        var row = new ActualRow { KpiId = k.Id, PeriodId = p.Id, Value = value, IsPass = pass, Achievement = ach, Rag = ScoringService.Rag(ach, d.Rules), Comment = comment, Source = source, EnteredBy = user, EnteredAt = at };
        await c.ExecuteAsync("""
            INSERT INTO kpi_actual (kpi_id, period_id, value, is_pass, rag, achievement, comment, source, entered_by, entered_at, created_by)
            VALUES (@KpiId, @PeriodId, @Value, @IsPass, @Rag, @Achievement, @Comment, @Source, @EnteredBy, @EnteredAt, @EnteredBy)
            ON DUPLICATE KEY UPDATE value = @Value, is_pass = @IsPass, rag = @Rag, achievement = @Achievement, comment = @Comment, source = @Source, entered_by = @EnteredBy, entered_at = @EnteredAt, updated_by = @EnteredBy
            """, row, tx);
        return row;
    }

    // ── Evidence files ──

    private string Root => Path.GetFullPath(Path.Combine(env.ContentRootPath, cfg["App:UploadPath"]!));

    private static string? Sniff(string ext, byte[] h) => ext switch
    {
        ".pdf" when h.AsSpan().StartsWith("%PDF"u8) => "application/pdf",
        ".jpg" or ".jpeg" when h.Length > 2 && h[0] == 0xFF && h[1] == 0xD8 => "image/jpeg",
        ".png" when h.AsSpan().StartsWith((ReadOnlySpan<byte>)[0x89, 0x50, 0x4E, 0x47]) => "image/png",
        ".xlsx" when h.AsSpan().StartsWith((ReadOnlySpan<byte>)[0x50, 0x4B, 3, 4]) => "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        _ => null
    };

    [HttpPost("attachments"), RequestSizeLimit(MaxBytes + 100_000)]
    public async Task<IActionResult> Upload([FromForm] long kpiId, [FromForm] int month, IFormFile file, int? cycle)
    {
        var me = await Me();
        if (file.Length is 0 or > MaxBytes) throw ApiException.Bad("ไฟล์ต้องไม่ว่าง และไม่เกิน 10 MB", "The file must not be empty and at most 10 MB.");
        using var ms = new MemoryStream();
        await file.CopyToAsync(ms);
        var bytes = ms.ToArray();
        var ext = Path.GetExtension(file.FileName).ToLowerInvariant();
        var type = Sniff(ext, bytes) ?? throw ApiException.Bad("รับเฉพาะไฟล์ PDF, JPG, PNG และ XLSX", "Only PDF, JPG, PNG and XLSX files are accepted.");
        var name = Path.GetFileName(file.FileName.Replace('\\', '/'));
        if (name.Length > 255) name = name[..(255 - ext.Length)] + ext;
        var rel = $"{Clock.Now:yyyy}/{Clock.Now:MM}/{Guid.NewGuid():N}{ext}";
        var full = Path.Combine(Root, rel);
        long id;
        try
        {
            id = await Db.Tx(async (c, tx) =>
            {
                var d = await CycleData.Load(c, cycle, tx);
                var k = d.KpiOf(kpiId.ToString());
                if (!me.CanEnterKpi(k.Id, k.OrgUnitId)) throw ApiException.Forbidden();
                var p = d.MonthOrThrow(month);
                if (!d.Collects(k, month)) throw ApiException.Conflict("KPI นี้ยังไม่เริ่มเก็บผลในเดือนนี้", "This KPI does not collect results in this month.");
                await LockOpen(c, tx, k.OrgUnitId, p.Id);
                await c.ExecuteAsync("INSERT IGNORE INTO kpi_actual (kpi_id, period_id, source, entered_by, entered_at, created_by) VALUES (@k, @p, @s, @u, @at, @u)", new { k = k.Id, p = p.Id, s = k.Source, u = me.Username, at = Clock.Now }, tx);
                var owner = await c.ExecuteScalarAsync<long>("SELECT id FROM kpi_actual WHERE kpi_id = @k AND period_id = @p", new { k = k.Id, p = p.Id }, tx);
                Directory.CreateDirectory(Path.GetDirectoryName(full)!);
                await System.IO.File.WriteAllBytesAsync(full, bytes);
                var fid = await c.ExecuteScalarAsync<long>("""
                    INSERT INTO attachment (owner_type, owner_id, file_name, stored_path, content_type, size_bytes, sha256, created_by) VALUES ('actual', @owner, @name, @rel, @type, @size, @sha, @u);
                    SELECT LAST_INSERT_ID();
                    """, new { owner, name, rel, type, size = bytes.LongLength, sha = Convert.ToHexStringLower(SHA256.HashData(bytes)), u = me.Username }, tx);
                await Log(c, tx, me, "create", "attachment", fid, $"แนบหลักฐาน {k.Code} เดือน {month}: {name}");
                return fid;
            });
        }
        catch { if (System.IO.File.Exists(full)) System.IO.File.Delete(full); throw; }
        return Done(new { id, name }, T("แนบไฟล์แล้ว", "File attached."));
    }

    public class FileRow { public string FileName { get; set; } = ""; public string StoredPath { get; set; } = ""; public string ContentType { get; set; } = ""; public long KpiId { get; set; } public long PeriodId { get; set; } public long OrgUnitId { get; set; } public int Year { get; set; } }
    private const string FileSql = """
        SELECT f.file_name, f.stored_path, f.content_type, a.kpi_id, a.period_id, k.org_unit_id, y.year FROM attachment f
        JOIN kpi_actual a ON a.id = f.owner_id JOIN kpi k ON k.id = a.kpi_id JOIN cycle y ON y.id = k.cycle_id WHERE f.id = @id AND f.owner_type = 'actual' AND f.is_active = 1
        """;

    [HttpGet("attachments/{id:long}")]
    public async Task<IActionResult> Download(long id)
    {
        var me = await Me();
        await using var c = await Db.Open();
        var f = await c.QueryFirstOrDefaultAsync<FileRow>(FileSql, new { id }) ?? throw ApiException.NotFound();
        var d = await CycleData.Load(c, f.Year);
        d.DemandRead(me, d.UnitById(f.OrgUnitId));
        var full = Path.Combine(Root, f.StoredPath);
        if (!System.IO.File.Exists(full)) throw ApiException.NotFound("ไม่พบไฟล์ในเครื่องแม่ข่าย", "The file is missing on the server.");
        Response.Headers.XContentTypeOptions = "nosniff";
        return PhysicalFile(full, f.ContentType, f.FileName);
    }

    [HttpDelete("attachments/{id:long}")]
    public async Task<IActionResult> Remove(long id)
    {
        var me = await Me();
        await Db.Tx(async (c, tx) =>
        {
            var f = await c.QueryFirstOrDefaultAsync<FileRow>(FileSql, new { id }, tx) ?? throw ApiException.NotFound();
            if (!me.CanEnterKpi(f.KpiId, f.OrgUnitId)) throw ApiException.Forbidden();
            await LockOpen(c, tx, f.OrgUnitId, f.PeriodId);
            await c.ExecuteAsync("UPDATE attachment SET is_active = 0, updated_by = @u WHERE id = @id", new { id, u = me.Username }, tx);
            await Log(c, tx, me, "delete", "attachment", id, $"เอาไฟล์แนบออก: {f.FileName}");
        });
        return Done(null, T("เอาไฟล์ออกแล้ว", "File removed."));
    }
}
