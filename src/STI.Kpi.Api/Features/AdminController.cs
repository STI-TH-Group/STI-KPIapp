using System.Text.Json;
using System.Text.RegularExpressions;
using Dapper;
using Microsoft.AspNetCore.Mvc;
using MySqlConnector;
using STI.Kpi.Api.Auth;
using STI.Kpi.Api.Common;

namespace STI.Kpi.Api.Features;

public record YearBody(int Year);
public record PeriodBody(string? Status, DateTime? Due);
public record RulesBody(decimal Green, decimal Amber, decimal Cap);
public record OrgUnitBody(string? Code, string? NameTh, string? NameEn, string? Parent);
public record AssignBody(string? Username, string? Role, string? Unit, long? KpiId);
public record ReopenBody(string Unit, int Month);

/// <summary>Settings. HR / KPI admin and the local admin only; every write is audited.</summary>
[Route("api/admin")]
public partial class AdminController(Db db, CallerAccessor caller, AppClock clock) : KpiControllerBase(db, caller, clock)
{
    private async Task<Caller> Admin()
    {
        var me = await Me();
        return me.IsAdmin ? me : throw ApiException.Forbidden("เฉพาะ HR / ผู้ดูแลระบบ", "HR / KPI admin only.");
    }

    [HttpPost("cycles")]
    public async Task<IActionResult> AddCycle(YearBody b)
    {
        var me = await Admin();
        if (b.Year is < 2027 or > 2100) throw ApiException.Bad("ปีไม่ถูกต้อง", "The year is not valid.");
        await Db.Tx(async (c, tx) =>
        {
            await c.ExecuteAsync("INSERT IGNORE INTO cycle (year, status, created_by) VALUES (@y, 'setting', @u)", new { y = b.Year, u = me.Username }, tx);
            var id = await c.ExecuteScalarAsync<long>("SELECT id FROM cycle WHERE year = @y", new { y = b.Year }, tx);
            // A new cycle starts with the previous year's rules and strategies.
            await c.ExecuteAsync("INSERT IGNORE INTO scoring_rule (cycle_id, green_min, amber_min, cap, bands_json, layer_split_json, created_by) SELECT @id, s.green_min, s.amber_min, s.cap, s.bands_json, s.layer_split_json, @u FROM scoring_rule s JOIN cycle y ON y.id = s.cycle_id WHERE y.year < @y ORDER BY y.year DESC LIMIT 1", new { id, y = b.Year, u = me.Username }, tx);
            await c.ExecuteAsync("INSERT IGNORE INTO strategy (cycle_id, code, name, name_th, created_by) SELECT @id, s.code, s.name, s.name_th, @u FROM strategy s WHERE s.is_active = 1 AND s.cycle_id = (SELECT y.id FROM cycle y WHERE y.year < @y ORDER BY y.year DESC LIMIT 1)", new { id, y = b.Year, u = me.Username }, tx);
            var n = await CreatePeriods(c, tx, id, b.Year, me.Username);
            await Log(c, tx, me, "create", "cycle", id, $"สร้างรอบปี {b.Year} และงวด {n} งวด");
        });
        return Done(null, T($"สร้างงวดของปี {b.Year} แล้ว", $"Periods for {b.Year} created."));
    }

    /// <summary>12 months, 4 quarters and the year. Monday to Friday count as working days; HR corrects a due date that meets a holiday.</summary>
    public static async Task<int> CreatePeriods(MySqlConnection c, MySqlTransaction? tx, long cycleId, int year, string user)
    {
        static DateTime Due(DateTime first)
        {
            for (int n = 0; ; first = first.AddDays(1))
                if (first.DayOfWeek is not (DayOfWeek.Saturday or DayOfWeek.Sunday) && ++n == 5) return first;
        }
        var rows = Enumerable.Range(1, 12).Select(m => new { cycleId, user, kind = "month", seq = m, on = new DateTime(year, m, 1), due = (DateTime?)Due(new DateTime(year, m, 1).AddMonths(1)) })
            .Concat(Enumerable.Range(1, 4).Select(q => new { cycleId, user, kind = "quarter", seq = q, on = new DateTime(year, q * 3 - 2, 1), due = (DateTime?)null }))
            .Append(new { cycleId, user, kind = "year", seq = 1, on = new DateTime(year, 1, 1), due = (DateTime?)null });
        return await c.ExecuteAsync("INSERT IGNORE INTO period (cycle_id, kind, seq, starts_on, entry_due_on, created_by) VALUES (@cycleId, @kind, @seq, @on, @due, @user)", rows, tx);
    }

    [HttpPut("periods/{id:long}")]
    public async Task<IActionResult> SetPeriod(long id, PeriodBody b)
    {
        var me = await Admin();
        await Db.Tx(async (c, tx) =>
        {
            var p = await c.QueryFirstOrDefaultAsync<PeriodRow>("SELECT * FROM period WHERE id = @id AND is_active = 1 FOR UPDATE", new { id }, tx) ?? throw ApiException.NotFound();
            if (p.Kind != "month") throw ApiException.Bad("เปิดปิดได้เฉพาะงวดรายเดือน", "Only monthly periods are opened and closed.");
            var ok = b.Status == null || b.Status == p.Status || (p.Status, b.Status) is ("planned", "open") or ("open", "planned") or ("open", "closed") or ("closed", "open") or ("closed", "locked");
            if (!ok) throw ApiException.Conflict("เปลี่ยนสถานะแบบนี้ไม่ได้ งวดที่ล็อกแล้วเปิดใหม่ไม่ได้", "This change is not allowed. A locked period cannot be reopened.");
            if (p.Status == "closed" && b.Status == "open" && await c.ExecuteScalarAsync<int>("SELECT COUNT(*) FROM review r JOIN period q ON q.id = r.period_id JOIN period m ON m.id = @id WHERE q.cycle_id = m.cycle_id AND r.stage <> 'draft' AND (q.kind = 'year' OR (q.kind = 'quarter' AND q.seq = CEIL(m.seq / 3)))", new { id }, tx) > 0)
                throw ApiException.Conflict("มีทีมที่ส่งหรือลงนามทบทวนไตรมาสของเดือนนี้แล้ว เปิดใหม่ไม่ได้", "A team has already sent or signed this month's quarter, so it cannot be reopened.");
            await c.ExecuteAsync("UPDATE period SET status = COALESCE(@Status, status), entry_due_on = COALESCE(@Due, entry_due_on), updated_by = @u WHERE id = @id", new { id, b.Status, b.Due, u = me.Username }, tx);
            if (b.Status == "open") await c.ExecuteAsync("UPDATE cycle y JOIN period p ON p.cycle_id = y.id SET y.status = 'open', y.updated_by = @u WHERE p.id = @id AND y.status = 'setting'", new { id, u = me.Username }, tx);
            await Log(c, tx, me, "update", "period", id, $"งวดเดือน {p.Seq}/{p.StartsOn.Year}: {p.Status} → {b.Status ?? p.Status}" + (b.Due is { } x ? $", ครบกำหนด {x:yyyy-MM-dd}" : ""));
        });
        return Done(null, T("บันทึกแล้ว", "Saved."));
    }

    [HttpPost("reopen-entry")]
    public async Task<IActionResult> Reopen(ReopenBody b, int? cycle)
    {
        var me = await Admin();
        await Db.Tx(async (c, tx) =>
        {
            var d = await CycleData.Load(c, cycle, tx);
            var u = d.UnitOf(b.Unit);
            var p = d.MonthOrThrow(b.Month);
            if (p.Status != "open") throw ApiException.Conflict("เปิดงวดเดือนนี้ก่อน", "Open this month first.");
            if (await c.ExecuteAsync("UPDATE entry_submission SET is_active = 0, updated_by = @by WHERE org_unit_id = @u AND period_id = @p AND is_active = 1", new { u = u.Id, p = p.Id, by = me.Username }, tx) == 0)
                throw ApiException.Conflict("ทีมนี้ยังไม่ได้ส่งผลเดือนนี้", "This team has not sent this month.");
            await Log(c, tx, me, "update", "entry", $"{u.Id}/{p.Id}", $"เปิดให้ {u.NameTh} แก้ผลเดือน {b.Month}/{d.Cycle.Year}");
        });
        return Done(null, T("เปิดให้ทีมแก้ไขแล้ว", "Reopened for the team."));
    }

    [HttpPut("rules")]
    public async Task<IActionResult> SetRules(RulesBody b, int? cycle)
    {
        var me = await Admin();
        if (b.Amber <= 0 || b.Green < b.Amber || b.Cap < b.Green || b.Cap > 1000) throw ApiException.Bad("ต้องเป็น เหลือง ≤ เขียว ≤ เพดาน และมากกว่า 0", "Must be amber ≤ green ≤ cap, all above 0.");
        await Db.Tx(async (c, tx) =>
        {
            var d = await CycleData.Load(c, cycle, tx);
            await c.ExecuteAsync("UPDATE scoring_rule SET green_min = @Green, amber_min = @Amber, cap = @Cap, updated_by = @u WHERE cycle_id = @id", new { b.Green, b.Amber, b.Cap, id = d.Cycle.Id, u = me.Username }, tx);
            await Recalculate(c, tx, await CycleData.Load(c, d.Cycle.Year, tx), null);
            await Log(c, tx, me, "update", "scoring_rule", d.Cycle.Id, $"เปลี่ยนกติกาสถานะ: เขียว ≥ {b.Green:0.##}%, เหลือง ≥ {b.Amber:0.##}%, เพดาน {b.Cap:0.##}%", new { d.Rules.Green, d.Rules.Amber, d.Rules.Cap }, b);
        });
        return Done(null, T("บันทึกกติกาแล้ว คำนวณใหม่ทุกเดือนที่ยังไม่ล็อก", "Rules saved; every month that is not locked was recalculated."));
    }

    /// <summary>Recomputes stored achievement and colour. Locked months keep what they were locked with.</summary>
    public static async Task Recalculate(MySqlConnection c, MySqlTransaction tx, CycleData d, long? kpiId)
    {
        foreach (var a in d.Actuals.Values.Where(a => kpiId == null || a.KpiId == kpiId).ToList())
        {
            var p = d.Periods.First(p => p.Id == a.PeriodId);
            if (p.Status == "locked" || d.Kpis.FirstOrDefault(k => k.Id == a.KpiId) is not { } k) continue;
            var t = d.TargetIn(k, p.Seq);
            var ach = Scoring.ScoringService.Achievement(k.Direction, a.Number, t?.For(p.Seq), t?.TargetLow, t?.TargetHigh, d.Rules);
            var rag = Scoring.ScoringService.Rag(ach, d.Rules);
            if (ach != a.Achievement || rag != a.Rag)
                await c.ExecuteAsync("UPDATE kpi_actual SET achievement = @ach, rag = @rag WHERE kpi_id = @KpiId AND period_id = @PeriodId", new { ach, rag, a.KpiId, a.PeriodId }, tx);
        }
    }

    [GeneratedRegex("^[A-Z0-9]{2,10}$")] private static partial Regex CodeRx();

    [HttpPost("org-units")]
    public async Task<IActionResult> AddUnit(OrgUnitBody b)
    {
        var me = await Admin();
        var code = b.Code?.Trim().ToUpperInvariant() ?? "";
        if (!CodeRx().IsMatch(code) || string.IsNullOrWhiteSpace(b.NameTh) || string.IsNullOrWhiteSpace(b.NameEn) || b.NameTh.Length > 200 || b.NameEn.Length > 200) throw ApiException.Bad("ใส่รหัส (A–Z, 0–9 ยาว 2–10 ตัว) และชื่อไทย อังกฤษ", "Enter a code (A–Z, 0–9, 2–10 characters) and both names.");
        await Db.Tx(async (c, tx) =>
        {
            var all = (await c.QueryAsync<UnitRow>("SELECT * FROM org_unit FOR UPDATE", null, tx)).ToList();
            if (all.Any(u => u.Code == code)) throw ApiException.Conflict("รหัสนี้มีแล้ว", "This code already exists.");
            var parent = string.IsNullOrEmpty(b.Parent) ? null : all.FirstOrDefault(u => u.Code == b.Parent) ?? throw ApiException.NotFound();
            if (parent == null && all.Count > 0) throw ApiException.Bad("เลือกหน่วยงานแม่", "Choose the parent unit.");
            if (parent?.Level == "team") throw ApiException.Bad("ทีมมีหน่วยงานย่อยไม่ได้", "A team cannot have units under it.");
            var level = parent == null ? "company" : parent.Level == "company" ? "division" : "team";
            var id = await c.ExecuteScalarAsync<long>("INSERT INTO org_unit (code, name, name_th, parent_id, level, created_by) VALUES (@code, @en, @th, @pid, @level, @u); SELECT LAST_INSERT_ID();", new { code, en = b.NameEn.Trim(), th = b.NameTh.Trim(), pid = parent?.Id, level, u = me.Username }, tx);
            await Log(c, tx, me, "create", "org_unit", id, $"เพิ่มหน่วยงาน {code} {b.NameTh}");
        });
        return Done(null, T("เพิ่มหน่วยงานแล้ว", "Unit added."));
    }

    [HttpGet("assignments")]
    public async Task<IActionResult> Assignments(int? cycle)
    {
        await Admin();
        await using var c = await Db.Open();
        var d = await CycleData.Load(c, cycle);
        var roles = await c.QueryAsync<(long Id, string User, string Role, string Unit)>("SELECT r.id, r.username, r.role, u.code FROM org_unit_role r JOIN org_unit u ON u.id = r.org_unit_id WHERE r.is_active = 1 ORDER BY u.id, r.role, r.username");
        var entry = await c.QueryAsync<(long Id, string User, string Kpi)>("SELECT a.id, a.username, k.code FROM kpi_assignment a JOIN kpi k ON k.id = a.kpi_id WHERE a.is_active = 1 AND k.is_active = 1 AND k.cycle_id = @id ORDER BY k.code", new { id = d.Cycle.Id });
        return Done(new
        {
            roles = roles.Select(r => new { r.Id, r.User, r.Role, r.Unit }), entry = entry.Select(e => new { e.Id, e.User, e.Kpi }),
            kpis = d.Kpis.Where(k => k.Status == "approved").Select(k => new { k.Id, k.Code, unit = d.UnitById(k.OrgUnitId).Code })
        });
    }

    [HttpPost("assignments")]
    public async Task<IActionResult> Assign(AssignBody b, int? cycle)
    {
        var me = await Admin();
        var user = b.Username?.Trim().ToLowerInvariant() ?? "";
        if (user.Length is < 2 or > 100 || user.Any(char.IsWhiteSpace)) throw ApiException.Bad("ใส่ชื่อผู้ใช้ AD", "Enter the AD username.");
        if (b.Role is not ("owner" or "reviewer" or "member" or "entry")) throw ApiException.Bad("เลือกบทบาท", "Choose a role.");
        await Db.Tx(async (c, tx) =>
        {
            var d = await CycleData.Load(c, cycle, tx);
            var unit = d.UnitOf(b.Unit);
            if (b.Role == "entry")
            {
                // One KPI, or every approved KPI of the unit when none is named.
                var ks = d.Kpis.Where(k => k.OrgUnitId == unit.Id && k.Status == "approved" && (b.KpiId == null || k.Id == b.KpiId)).ToList();
                if (ks.Count == 0) throw ApiException.Bad("หน่วยงานนี้ยังไม่มี KPI ที่อนุมัติ", "This unit has no approved KPI.");
                await c.ExecuteAsync("INSERT INTO kpi_assignment (kpi_id, username, created_by) VALUES (@Id, @user, @u) ON DUPLICATE KEY UPDATE is_active = 1, updated_by = @u", ks.Select(k => new { k.Id, user, u = me.Username }), tx);
            }
            else await c.ExecuteAsync("INSERT INTO org_unit_role (org_unit_id, username, role, created_by) VALUES (@Id, @user, @Role, @u) ON DUPLICATE KEY UPDATE is_active = 1, updated_by = @u", new { unit.Id, user, b.Role, u = me.Username }, tx);
            await Log(c, tx, me, "create", "assignment", unit.Id, $"มอบหมาย {user} เป็น {b.Role} ของ {unit.Code}");
        });
        return Done(null, T("บันทึกแล้ว", "Saved."));
    }

    [HttpDelete("assignments/{kind}/{id:long}")]
    public async Task<IActionResult> Unassign(string kind, long id)
    {
        var me = await Admin();
        var table = kind switch { "role" => "org_unit_role", "entry" => "kpi_assignment", _ => throw ApiException.NotFound() };
        await Db.Tx(async (c, tx) =>
        {
            if (await c.ExecuteAsync($"UPDATE {table} SET is_active = 0, updated_by = @u WHERE id = @id AND is_active = 1", new { id, u = me.Username }, tx) == 0) throw ApiException.NotFound();
            await Log(c, tx, me, "delete", "assignment", id, $"ยกเลิกการมอบหมาย ({kind})");
        });
        return Done(null, T("ยกเลิกแล้ว", "Removed."));
    }

    [HttpGet("audit")]
    public async Task<IActionResult> AuditList(string? search, int page = 1, int pageSize = 30)
    {
        await Admin();
        page = Math.Max(1, page); pageSize = Math.Clamp(pageSize, 1, 200);
        await using var c = await Db.Open();
        var q = string.IsNullOrWhiteSpace(search) ? null : "%" + search.Trim().Replace("\\", "\\\\").Replace("%", "\\%").Replace("_", "\\_") + "%";
        const string where = "WHERE (@q IS NULL OR username LIKE @q OR note LIKE @q OR action LIKE @q)";
        var total = await c.ExecuteScalarAsync<int>("SELECT COUNT(*) FROM audit_log " + where, new { q });
        var rows = await c.QueryAsync<(DateTime At, string? User, string Action, string? Entity, string? Note)>($"SELECT occurred_at, username, action, entity_type, note FROM audit_log {where} ORDER BY occurred_at DESC, id DESC LIMIT @n OFFSET @o", new { q, n = pageSize, o = (page - 1) * pageSize });
        return Done(rows.Select(r => new { at = r.At.ToString("yyyy-MM-ddTHH:mm:ss"), r.User, r.Action, r.Entity, r.Note }), page: new(page, pageSize, total));
    }
}
