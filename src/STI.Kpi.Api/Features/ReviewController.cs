using Dapper;
using Microsoft.AspNetCore.Mvc;
using MySqlConnector;
using STI.Kpi.Api.Auth;
using STI.Kpi.Api.Common;
using STI.Kpi.Api.Features.Scoring;

namespace STI.Kpi.Api.Features;

public class ReviewRow
{
    public long Id { get; set; } public long OrgUnitId { get; set; } public string Stage { get; set; } = "draft"; public string? Highlights { get; set; } public string? Issues { get; set; }
    public string? OwnerSignedBy { get; set; } public DateTime? OwnerSignedAt { get; set; } public string? ReviewerSignedBy { get; set; } public DateTime? ReviewerSignedAt { get; set; }
    public string? ExecSignedBy { get; set; } public DateTime? ExecSignedAt { get; set; } public DateTime UpdatedAt { get; set; }
}
public class ActionRow { public long Id { get; set; } public string Action { get; set; } = ""; public string? OwnerName { get; set; } public DateTime? DueOn { get; set; } public string Status { get; set; } = ""; public int Quarter { get; set; } }
public class ChangeRow { public long Id { get; set; } public long KpiId { get; set; } public decimal? FromTarget { get; set; } public decimal? ToTarget { get; set; } public string? Reason { get; set; } public string Status { get; set; } = ""; public string CreatedBy { get; set; } = ""; }

/// <summary>Step: save | send (owner) | sign or return (reviewer).</summary>
public record ReviewBody(string Unit, int Quarter, string? Highlights, string? Issues, Dictionary<long, int?>? Scores, string Step);
public record ActionBody(string Unit, int Quarter, string? Action, string? OwnerName, DateTime? DueOn);
public record StatusBody(string? Status);
public record ChangeBody(long KpiId, decimal? ToTarget, string? Reason);
public record DecideBody(bool Approve, int? Quarter);
public record YearEndBody(string Unit, string? Note, Dictionary<long, string>? Decisions);
public record UnitBody(string Unit);

[Route("api")]
public class ReviewController(Db db, CallerAccessor caller, AppClock clock, IConfiguration cfg, IWebHostEnvironment env) : KpiControllerBase(db, caller, clock)
{
    private static PeriodRow Period(CycleData d, string kind, int seq) =>
        d.Periods.FirstOrDefault(p => p.Kind == kind && p.Seq == seq) ?? throw ApiException.NotFound("ยังไม่ได้สร้างงวดของปีนี้", "The periods of this cycle have not been created yet.");
    private static int[] Months(int q) => q is >= 1 and <= 4 ? [q * 3 - 2, q * 3 - 1, q * 3] : throw ApiException.NotFound();
    private static bool Closed(CycleData d, IEnumerable<int> months) => months.All(m => d.Month(m)?.Status is "closed" or "locked");

    private static async Task<ReviewRow?> Find(MySqlConnection c, MySqlTransaction? tx, long unit, long period) =>
        await c.QueryFirstOrDefaultAsync<ReviewRow>("SELECT * FROM review WHERE org_unit_id = @unit AND period_id = @period AND is_active = 1" + (tx == null ? "" : " FOR UPDATE"), new { unit, period }, tx);

    private static async Task<ReviewRow> FindOrCreate(MySqlConnection c, MySqlTransaction tx, long unit, long period, string user)
    {
        await c.ExecuteAsync("INSERT IGNORE INTO review (org_unit_id, period_id, created_by) VALUES (@unit, @period, @user)", new { unit, period, user }, tx);
        return (await Find(c, tx, unit, period))!;
    }

    [HttpGet("reviews")]
    public async Task<IActionResult> Get(int? cycle, string unit, int quarter)
    {
        var me = await Me();
        await using var c = await Db.Open();
        var d = await CycleData.Load(c, cycle);
        var u = d.UnitOf(unit);
        d.DemandRead(me, u);
        var ms = Months(quarter);
        var p = Period(d, "quarter", quarter);
        var r = await Find(c, null, u.Id, p.Id);
        var stage = r?.Stage ?? "draft";
        var scores = (await c.QueryAsync<(long Kpi, string Kind, int Score)>("SELECT kpi_id, kind, score FROM assessment WHERE period_id = @id AND is_active = 1", new { id = p.Id })).ToDictionary(x => (x.Kpi, x.Kind), x => x.Score);
        int? S(long k, string kind) => scores.TryGetValue((k, kind), out var s) ? s : null;
        var rows = d.UnitKpis(u.Id, ms).Select(k => new { K = k, V = d.Over(k, ms), W = d.WeightOf(k, ms[2]) }).ToList();
        var actions = await c.QueryAsync<ActionRow>("""
            SELECT a.id, a.action, a.owner_name, a.due_on, a.status, p.seq AS quarter FROM review_action a JOIN review r ON r.id = a.review_id JOIN period p ON p.id = r.period_id
            WHERE r.org_unit_id = @u AND p.cycle_id = @c AND p.kind = 'quarter' AND a.is_active = 1 AND (p.seq = @q OR (p.seq < @q AND a.status = 'open')) ORDER BY p.seq, a.id
            """, new { u = u.Id, c = d.Cycle.Id, q = quarter });
        var changes = await c.QueryAsync<ChangeRow>("SELECT r.* FROM change_request r JOIN kpi k ON k.id = r.kpi_id WHERE k.org_unit_id = @u AND k.cycle_id = @c AND r.is_active = 1 ORDER BY r.id", new { u = u.Id, c = d.Cycle.Id });
        var stages = (await c.QueryAsync<(long Unit, string Stage)>("SELECT org_unit_id, stage FROM review WHERE period_id = @id AND is_active = 1", new { id = p.Id })).ToDictionary(x => x.Unit, x => x.Stage);
        var ready = Closed(d, ms);
        var canReview = d.CanReview(me, u.Id);
        return Done(new
        {
            unit = u.Code, quarter, stage, ready, r?.Highlights, r?.Issues, r?.OwnerSignedBy, r?.ReviewerSignedBy,
            ownerCan = ready && stage == "draft" && me.OwnsUnit(u.Id), reviewerCan = ready && stage == "sent" && canReview && r?.OwnerSignedBy != me.Username,
            canAddAction = stage != "signed" && (me.OwnsUnit(u.Id) || canReview), canCloseAction = me.OwnsUnit(u.Id) || canReview, canRequestChange = me.OwnsUnit(u.Id),
            rows = rows.Select(x => new { x.K.Id, x.K.Code, th = x.K.NameTh, en = x.K.Name, x.V.Value, x.V.Target, x.V.Achievement, x.V.Rag, system = x.V.Score, self = S(x.K.Id, "self"), reviewer = S(x.K.Id, "reviewer"), weight = x.W }),
            score = ScoringService.Weighted(rows.Select(x => (x.W, (decimal?)(S(x.K.Id, "reviewer") ?? S(x.K.Id, "self") ?? x.V.Score)))),
            actions = actions.Select(a => new { a.Id, a.Action, a.OwnerName, dueOn = a.DueOn?.ToString("yyyy-MM-dd"), a.Status, a.Quarter }),
            changes = changes.Select(x => new { x.Id, kpi = d.Kpis.FirstOrDefault(k => k.Id == x.KpiId)?.Code, x.KpiId, x.FromTarget, x.ToTarget, x.Reason, x.Status, canDecide = x.Status == "pending" && canReview && x.CreatedBy != me.Username }),
            stages = d.Units.Where(x => stages.ContainsKey(x.Id)).ToDictionary(x => x.Code, x => stages[x.Id])
        });
    }

    [HttpPut("reviews")]
    public async Task<IActionResult> Put(ReviewBody b, int? cycle)
    {
        var me = await Me();
        if (b.Step is not ("save" or "send" or "sign" or "return")) throw ApiException.Bad("คำสั่งไม่ถูกต้อง", "Unknown step.");
        await Db.Tx(async (c, tx) =>
        {
            var d = await CycleData.Load(c, cycle, tx);
            var u = d.UnitOf(b.Unit);
            var ms = Months(b.Quarter);
            var p = Period(d, "quarter", b.Quarter);
            var owner = me.OwnsUnit(u.Id);
            var reviewer = d.CanReview(me, u.Id);
            if (!owner && !reviewer) throw ApiException.Forbidden();
            if (!Closed(d, ms)) throw ApiException.Conflict("ไตรมาสนี้ยังไม่ปิดครบทุกเดือน", "The months of this quarter are not all closed yet.");
            var r = await FindOrCreate(c, tx, u.Id, p.Id, me.Username);
            var kind = r.Stage switch
            {
                "draft" when owner && b.Step is "save" or "send" => "self",
                "sent" when reviewer && b.Step != "send" => "reviewer",
                "signed" => throw ApiException.Conflict("ไตรมาสนี้ลงนามแล้ว แก้ไขไม่ได้", "This quarter is signed and cannot be changed."),
                _ => throw ApiException.Conflict("ขั้นตอนนี้ยังไม่ใช่ของคุณ โหลดหน้าใหม่แล้วลองอีกครั้ง", "It is not your step. Reload and try again.")
            };
            if (kind == "self" && !owner) throw ApiException.Forbidden();
            if (kind == "reviewer" && r.OwnerSignedBy == me.Username) throw ApiException.Forbidden("ผู้ประเมินตนเองตรวจผลของตัวเองไม่ได้", "You cannot review your own self-assessment.");
            var kpis = d.UnitKpis(u.Id, ms).ToList();
            foreach (var (id, s) in b.Scores ?? [])
            {
                if (kpis.All(k => k.Id != id)) throw ApiException.NotFound("ไม่พบ KPI นี้ในหน่วยงาน", "This KPI does not belong to the unit.");
                if (s is < 1 or > 5) throw ApiException.Bad("คะแนนต้องอยู่ระหว่าง 1 ถึง 5", "Scores run from 1 to 5.");
                if (s == null) await c.ExecuteAsync("DELETE FROM assessment WHERE kpi_id = @id AND period_id = @p AND kind = @kind", new { id, p = p.Id, kind }, tx);
                else await SaveScore(c, tx, id, p.Id, kind, s.Value, me.Username);
            }
            if (kind == "self") await c.ExecuteAsync("UPDATE review SET highlights = @Highlights, issues = @Issues, updated_by = @u WHERE id = @id", new { r.Id, b.Highlights, b.Issues, u = me.Username }, tx);
            if (b.Step == "return")
            {
                await c.ExecuteAsync("UPDATE review SET stage = 'draft', owner_signed_by = NULL, owner_signed_at = NULL, updated_by = @u WHERE id = @id", new { id = r.Id, u = me.Username }, tx);
                await Log(c, tx, me, "return", "review", r.Id, $"ส่งทบทวนไตรมาส {b.Quarter} กลับให้ {u.NameTh}");
                return;
            }
            if (b.Step == "save") return;
            var have = (await c.QueryAsync<long>("SELECT kpi_id FROM assessment WHERE period_id = @p AND kind = @kind", new { p = p.Id, kind }, tx)).ToHashSet();
            var miss = kpis.Where(k => !have.Contains(k.Id)).ToList();
            if (miss.Count > 0) throw ApiException.Bad("ให้คะแนนให้ครบทุก KPI ก่อน: " + string.Join(", ", miss.Select(k => k.NameTh)), "Score every KPI first: " + string.Join(", ", miss.Select(k => k.Name)));
            if (b.Step == "send")
                await c.ExecuteAsync("UPDATE review SET stage = 'sent', owner_signed_by = @u, owner_signed_at = @now, updated_by = @u WHERE id = @id", new { id = r.Id, u = me.Username, now = Clock.Now }, tx);
            else
            {
                foreach (var k in kpis) if (d.Over(k, ms).Score is { } s) await SaveScore(c, tx, k.Id, p.Id, "system", s, me.Username);
                await c.ExecuteAsync("UPDATE review SET stage = 'signed', reviewer_signed_by = @u, reviewer_signed_at = @now, updated_by = @u WHERE id = @id", new { id = r.Id, u = me.Username, now = Clock.Now }, tx);
            }
            await Log(c, tx, me, b.Step == "send" ? "submit" : "sign", "review", r.Id, $"{(b.Step == "send" ? "ส่งทบทวนให้ผู้ตรวจ" : "ลงนามทบทวน")} ไตรมาส {b.Quarter} {u.NameTh}");
        });
        return Done(null, b.Step switch
        {
            "send" => T("ส่งให้ผู้ตรวจแล้ว", "Sent to the reviewer."), "sign" => T("ลงนามแล้ว ผลไตรมาสถูกล็อก", "Signed. Quarter results locked."),
            "return" => T("ส่งกลับให้เจ้าของแก้ไขแล้ว", "Returned to the owner."), _ => T("บันทึกแล้ว", "Saved.")
        });
    }

    private static Task SaveScore(MySqlConnection c, MySqlTransaction tx, long kpi, long period, string kind, int score, string user) => c.ExecuteAsync("""
        INSERT INTO assessment (kpi_id, period_id, kind, score, created_by) VALUES (@kpi, @period, @kind, @score, @user)
        ON DUPLICATE KEY UPDATE score = @score, is_active = 1, updated_by = @user
        """, new { kpi, period, kind, score, user }, tx);

    [HttpPost("reviews/actions")]
    public async Task<IActionResult> AddAction(ActionBody b, int? cycle)
    {
        var me = await Me();
        if (string.IsNullOrWhiteSpace(b.Action)) throw ApiException.Bad("ใส่สิ่งที่จะทำ", "Enter the action.");
        if (b.OwnerName?.Length > 100) throw ApiException.Bad("ชื่อผู้รับผิดชอบยาวเกินไป", "The owner name is too long.");
        await Db.Tx(async (c, tx) =>
        {
            var d = await CycleData.Load(c, cycle, tx);
            var u = d.UnitOf(b.Unit);
            if (!me.OwnsUnit(u.Id) && !d.CanReview(me, u.Id)) throw ApiException.Forbidden();
            _ = Months(b.Quarter);
            var r = await FindOrCreate(c, tx, u.Id, Period(d, "quarter", b.Quarter).Id, me.Username);
            if (r.Stage == "signed") throw ApiException.Conflict("ไตรมาสนี้ลงนามแล้ว", "This quarter is signed.");
            await c.ExecuteAsync("INSERT INTO review_action (review_id, action, owner_name, due_on, created_by) VALUES (@Id, @Action, @OwnerName, @DueOn, @u)", new { r.Id, Action = b.Action.Trim(), b.OwnerName, b.DueOn, u = me.Username }, tx);
            await Log(c, tx, me, "create", "review_action", r.Id, $"เพิ่มแผนการแก้ไข {u.NameTh}: {b.Action}");
        });
        return Done(null, T("เพิ่มแล้ว", "Added."));
    }

    [HttpPut("reviews/actions/{id:long}")]
    public async Task<IActionResult> SetAction(long id, StatusBody b)
    {
        var me = await Me();
        if (b.Status is not ("open" or "done")) throw ApiException.Bad("สถานะไม่ถูกต้อง", "Unknown status.");
        await Db.Tx(async (c, tx) =>
        {
            var x = (await c.QueryAsync<(long Unit, int Year)>("SELECT r.org_unit_id, y.year FROM review_action a JOIN review r ON r.id = a.review_id JOIN period p ON p.id = r.period_id JOIN cycle y ON y.id = p.cycle_id WHERE a.id = @id AND a.is_active = 1 FOR UPDATE", new { id }, tx)).ToList();
            if (x.Count == 0) throw ApiException.NotFound();
            var d = await CycleData.Load(c, x[0].Year, tx);
            if (!me.OwnsUnit(x[0].Unit) && !d.CanReview(me, x[0].Unit)) throw ApiException.Forbidden();
            await c.ExecuteAsync("UPDATE review_action SET status = @s, updated_by = @u WHERE id = @id", new { id, s = b.Status, u = me.Username }, tx);
            await Log(c, tx, me, "update", "review_action", id, $"แผนการแก้ไข → {b.Status}");
        });
        return Done(null, T("บันทึกแล้ว", "Saved."));
    }

    [HttpPost("reviews/change-requests")]
    public async Task<IActionResult> RequestChange(ChangeBody b, int? cycle)
    {
        var me = await Me();
        if (b.ToTarget is not >= 0 || string.IsNullOrWhiteSpace(b.Reason)) throw ApiException.Bad("ใส่เป้าใหม่ (ไม่ติดลบ) และเหตุผล", "Enter the new target (not negative) and the reason.");
        await Db.Tx(async (c, tx) =>
        {
            await c.ExecuteAsync("SELECT id FROM kpi WHERE id = @id FOR UPDATE", new { id = b.KpiId }, tx);
            var d = await CycleData.Load(c, cycle, tx);
            var k = d.KpiOf(b.KpiId.ToString());
            if (!me.OwnsUnit(k.OrgUnitId)) throw ApiException.Forbidden();
            var t = d.Current(k.Id);
            if (k.Status != "approved") throw ApiException.Conflict("KPI นี้ยังไม่อนุมัติ", "This KPI is not approved.");
            if (t?.Target == null || t.Milestones != null) throw ApiException.Conflict("KPI ที่ใช้เป้ารายเดือนหรือเป้าแบบช่วง ปรับด้วยวิธีนี้ไม่ได้", "A KPI with monthly milestones or a range target cannot be changed this way.");
            if (await c.ExecuteScalarAsync<int>("SELECT COUNT(*) FROM change_request WHERE kpi_id = @id AND status = 'pending' AND is_active = 1", new { id = k.Id }, tx) > 0)
                throw ApiException.Conflict("KPI นี้มีคำขอที่รออนุมัติอยู่แล้ว", "This KPI already has a pending request.");
            await c.ExecuteAsync("INSERT INTO change_request (kpi_id, from_target, to_target, reason, created_by) VALUES (@id, @f, @t, @r, @u)", new { id = k.Id, f = t.Target, t = b.ToTarget, r = b.Reason.Trim(), u = me.Username }, tx);
            await Log(c, tx, me, "submit", "kpi", k.Id, $"ขอปรับเป้า {k.Code}: {t.Target:0.####} → {b.ToTarget:0.####}");
        });
        return Done(null, T("ส่งคำขอปรับเป้าแล้ว", "Target-change request sent."));
    }

    [HttpPost("reviews/change-requests/{id:long}/decide")]
    public async Task<IActionResult> Decide(long id, DecideBody b, int? cycle)
    {
        var me = await Me();
        await Db.Tx(async (c, tx) =>
        {
            var x = await c.QueryFirstOrDefaultAsync<ChangeRow>("SELECT * FROM change_request WHERE id = @id AND is_active = 1 FOR UPDATE", new { id }, tx) ?? throw ApiException.NotFound();
            var d = await CycleData.Load(c, cycle, tx);
            var k = d.KpiOf(x.KpiId.ToString());
            if (!d.CanReview(me, k.OrgUnitId) || x.CreatedBy == me.Username) throw ApiException.Forbidden();
            if (x.Status != "pending") throw ApiException.Conflict("คำขอนี้ตัดสินแล้ว", "This request has already been decided.");
            long? review = b.Quarter is { } q ? (await FindOrCreate(c, tx, k.OrgUnitId, Period(d, "quarter", q).Id, me.Username)).Id : null;
            await c.ExecuteAsync("UPDATE change_request SET status = @s, decided_in_review_id = @review, updated_by = @u WHERE id = @id", new { id, review, s = b.Approve ? "approved" : "rejected", u = me.Username }, tx);
            if (b.Approve)
                // A new version: the original target stays in the history and keeps scoring the earlier months.
                await c.ExecuteAsync("""
                    INSERT INTO kpi_target (kpi_id, version, baseline, target, target_low, target_high, weight, milestones_json, approved_by, approved_at, change_request_id, created_by)
                    SELECT kpi_id, version + 1, baseline, @to, target_low, target_high, weight, milestones_json, @u, @now, @id, @u FROM kpi_target WHERE kpi_id = @k AND is_active = 1 ORDER BY version DESC LIMIT 1
                    """, new { id, k = k.Id, to = x.ToTarget, u = me.Username, now = Clock.Now }, tx);
            await Log(c, tx, me, b.Approve ? "approve" : "return", "kpi", k.Id, $"{(b.Approve ? "อนุมัติ" : "ไม่อนุมัติ")}ปรับเป้า {k.Code}: {x.FromTarget:0.####} → {x.ToTarget:0.####}");
            if (b.Approve) await AdminController.Recalculate(c, tx, await CycleData.Load(c, d.Cycle.Year, tx), k.Id);
        });
        return Done(null, b.Approve ? T("อนุมัติปรับเป้าแล้ว", "Target change approved.") : T("ไม่อนุมัติคำขอแล้ว", "Request rejected."));
    }

    // ── Year-end ──

    private static readonly int[] Year = [.. Enumerable.Range(1, 12)];
    private bool YearReady(CycleData d) => Closed(d, Year) || (env.IsDevelopment() && cfg.GetValue<bool>("App:AllowEarlyYearEnd"));
    private static int Signed(ReviewRow? r) => r?.ExecSignedAt != null ? 3 : r?.ReviewerSignedAt != null ? 2 : r?.OwnerSignedAt != null ? 1 : 0;

    private static bool CanSign(CycleData d, Caller me, UnitRow u, ReviewRow? r) => Signed(r) switch
    {
        0 => me.OwnsUnit(u.Id),
        1 => d.CanReview(me, u.Id) && r!.OwnerSignedBy != me.Username,
        2 => me.IsExec && r!.OwnerSignedBy != me.Username && r.ReviewerSignedBy != me.Username,
        _ => false
    };

    [HttpGet("year-end")]
    public async Task<IActionResult> GetYear(int? cycle, string unit)
    {
        var me = await Me();
        await using var c = await Db.Open();
        var d = await CycleData.Load(c, cycle);
        var u = d.UnitOf(unit);
        d.DemandRead(me, u);
        var r = await Find(c, null, u.Id, Period(d, "year", 1).Id);
        var dec = (await c.QueryAsync<(long Kpi, string Dec)>("SELECT kpi_id, decision FROM year_end_decision WHERE cycle_id = @id AND is_active = 1", new { id = d.Cycle.Id })).ToDictionary(x => x.Kpi, x => x.Dec);
        var ready = YearReady(d);
        var rows = d.UnitKpis(u.Id, Year).Select(k => new { K = k, V = d.Over(k, Year) }).ToList();
        return Done(new
        {
            unit = u.Code, ready, preview = !Closed(d, Year), signed = Signed(r), note = r?.Highlights, signers = new[] { r?.OwnerSignedBy, r?.ReviewerSignedBy, r?.ExecSignedBy },
            canEdit = ready && Signed(r) == 0 && me.OwnsUnit(u.Id), canSign = ready && CanSign(d, me, u, r),
            strategies = d.Strategies.Select(s =>
            {
                var xs = d.Kpis.Where(k => d.Collects(k, 12) && d.StrategyOf(k)?.Id == s.Id).Select(k => d.Over(k, Year).Score).Where(x => x != null).ToList();
                return new { s.Code, score = xs.Count == 0 ? null : xs.Average() };
            }),
            rows = rows.Select(x => new { x.K.Id, x.K.Code, th = x.K.NameTh, en = x.K.Name, x.V.Value, x.V.Target, x.V.Achievement, x.V.Rag, x.V.Score, decision = dec.GetValueOrDefault(x.K.Id, "keep") }),
            score = ScoringService.Weighted(rows.Select(x => (d.WeightOf(x.K, 12), (decimal?)x.V.Score)))
        });
    }

    [HttpPut("year-end")]
    public async Task<IActionResult> PutYear(YearEndBody b, int? cycle)
    {
        var me = await Me();
        await Db.Tx(async (c, tx) => { await SaveYear(c, tx, me, b, cycle); });
        return Done(null, T("บันทึกแล้ว", "Saved."));
    }

    private async Task<(CycleData, UnitRow, ReviewRow)> OpenYear(MySqlConnection c, MySqlTransaction tx, Caller me, string unit, int? cycle)
    {
        var d = await CycleData.Load(c, cycle, tx);
        var u = d.UnitOf(unit);
        if (!d.CanRead(me, u.Id)) throw ApiException.Forbidden();
        if (!YearReady(d)) throw ApiException.Conflict("ยังไม่ปิดครบทุกเดือนของปี", "The months of the year are not all closed yet.");
        return (d, u, await FindOrCreate(c, tx, u.Id, Period(d, "year", 1).Id, me.Username));
    }

    private async Task SaveYear(MySqlConnection c, MySqlTransaction tx, Caller me, YearEndBody b, int? cycle)
    {
        var (d, u, r) = await OpenYear(c, tx, me, b.Unit, cycle);
        if (!me.OwnsUnit(u.Id)) throw ApiException.Forbidden();
        if (Signed(r) > 0) throw ApiException.Conflict("เจ้าของลงนามแล้ว แก้ไขไม่ได้", "The owner has signed; it cannot be changed.");
        await c.ExecuteAsync("UPDATE review SET highlights = @Note, updated_by = @u WHERE id = @Id", new { r.Id, b.Note, u = me.Username }, tx);
        foreach (var (id, dec) in b.Decisions ?? [])
        {
            if (dec is not ("keep" or "change" or "retire")) throw ApiException.Bad("เลือกข้อเสนอไม่ถูกต้อง", "Unknown decision.");
            if (d.KpiOf(id.ToString()).OrgUnitId != u.Id) throw ApiException.Forbidden();
            await c.ExecuteAsync("INSERT INTO year_end_decision (kpi_id, cycle_id, decision, created_by) VALUES (@id, @c, @dec, @u) ON DUPLICATE KEY UPDATE decision = @dec, updated_by = @u", new { id, c = d.Cycle.Id, dec, u = me.Username }, tx);
        }
    }

    [HttpPost("year-end/sign")]
    public async Task<IActionResult> Sign(YearEndBody b, int? cycle)
    {
        var me = await Me();
        await Db.Tx(async (c, tx) =>
        {
            var (d, u, r) = await OpenYear(c, tx, me, b.Unit, cycle);
            if (!CanSign(d, me, u, r)) throw ApiException.Forbidden("ยังไม่ถึงลำดับลงนามของคุณ", "It is not your turn to sign.");
            var step = Signed(r);
            if (step == 0)
            {
                await SaveYear(c, tx, me, b, cycle);
                // Every KPI ends the year with a decision; the ones left alone are "keep".
                await c.ExecuteAsync("INSERT IGNORE INTO year_end_decision (kpi_id, cycle_id, decision, created_by) SELECT id, cycle_id, 'keep', @u FROM kpi WHERE cycle_id = @c AND org_unit_id = @unit AND status = 'approved' AND is_active = 1", new { u = me.Username, c = d.Cycle.Id, unit = u.Id }, tx);
            }
            var col = new[] { "owner", "reviewer", "exec" }[step];
            await c.ExecuteAsync($"UPDATE review SET {col}_signed_by = @u, {col}_signed_at = @now, stage = @stage, updated_by = @u WHERE id = @id", new { id = r.Id, u = me.Username, now = Clock.Now, stage = step == 2 ? "signed" : "sent" }, tx);
            await Log(c, tx, me, "sign", "review", r.Id, $"ลงนามประเมินผลปลายปี {d.Cycle.Year} {u.NameTh} (ลำดับ {step + 1})");
        });
        return Done(null, T("ลงนามแล้ว", "Signed."));
    }
}
