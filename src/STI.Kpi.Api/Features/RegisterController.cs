using System.Text.Json;
using Dapper;
using Microsoft.AspNetCore.Mvc;
using MySqlConnector;
using STI.Kpi.Api.Auth;
using STI.Kpi.Api.Common;

namespace STI.Kpi.Api.Features;

public record KpiBody(string? OrgUnit, string? NameTh, string? NameEn, string? Definition, string? Formula, string? Unit, string? Direction, string? Aggregation,
    string? Source, string? Layer, string? Strategy, long? ParentKpiId, decimal? Baseline, decimal? Target, decimal? TargetLow, decimal? TargetHigh,
    decimal? Weight, decimal[]? Milestones, bool Submit, string? UpdatedAt);
public record CommentBody(string? Comment, string? UpdatedAt);

[Route("api/kpis")]
public class RegisterController(Db db, CallerAccessor caller, AppClock clock) : KpiControllerBase(db, caller, clock)
{
    private static string Stamp(DateTime t) => t.ToString("yyyy-MM-ddTHH:mm:ss");

    private static object Row(CycleData d, KpiRow k)
    {
        var t = d.Current(k.Id);
        var parent = d.Kpis.FirstOrDefault(x => x.Id == k.ParentKpiId);
        return new
        {
            k.Id, k.Code, th = k.NameTh, en = k.Name, orgUnit = d.UnitById(k.OrgUnitId).Code, k.Unit, k.Direction, k.Aggregation, k.Source, k.Status, k.Layer,
            strategy = d.StrategyOf(k)?.Code, parentCode = parent?.Code, t?.Baseline, t?.Target, t?.TargetLow, t?.TargetHigh, t?.Weight,
            hasMilestones = t?.Milestones != null, updatedAt = Stamp(k.UpdatedAt)
        };
    }

    [HttpGet]
    public async Task<IActionResult> List(int? cycle, string? unit, string? strategy, string? status, string? layer, string? search, int page = 1, int pageSize = 50)
    {
        if ((await Me()).IsLocal) throw ApiException.Forbidden();
        await using var c = await Db.Open();
        var d = await CycleData.Load(c, cycle);
        IEnumerable<KpiRow> q = d.Kpis;
        if (!string.IsNullOrEmpty(unit)) { var u = d.UnitOf(unit); q = q.Where(k => k.OrgUnitId == u.Id || d.UnitById(k.OrgUnitId).ParentId == u.Id && u.Level != "company"); }
        if (!string.IsNullOrEmpty(strategy)) q = q.Where(k => d.StrategyOf(k)?.Code == strategy);
        if (!string.IsNullOrEmpty(status)) q = q.Where(k => k.Status == status);
        if (!string.IsNullOrEmpty(layer)) q = q.Where(k => k.Layer == layer);
        if (!string.IsNullOrWhiteSpace(search)) q = q.Where(k => $"{k.Code} {k.Name} {k.NameTh}".Contains(search.Trim(), StringComparison.OrdinalIgnoreCase));
        var all = q.ToList();
        page = Math.Max(1, page); pageSize = Math.Clamp(pageSize, 1, 200);
        return Done(all.Skip((page - 1) * pageSize).Take(pageSize).Select(k => Row(d, k)), page: new(page, pageSize, all.Count));
    }

    /// <summary>Base / Goal weight split of a unit's set. A soft warning only.</summary>
    [HttpGet("split")]
    public async Task<IActionResult> Split(int? cycle, string unit)
    {
        var me = await Me();
        await using var c = await Db.Open();
        var d = await CycleData.Load(c, cycle);
        var u = d.UnitOf(unit);
        d.DemandRead(me, u);
        var set = d.Kpis.Where(k => k.OrgUnitId == u.Id && k.Status != "retired").ToList();
        decimal W(string layer) => set.Where(k => k.Layer == layer).Sum(k => d.Current(k.Id)?.Weight ?? 0);
        decimal b = W("base"), g = W("goal"), total = b + g;
        decimal? min = null, max = null;
        if (d.LayerSplitJson != null && JsonDocument.Parse(d.LayerSplitJson).RootElement.TryGetProperty(u.Level, out var r)) { min = r.GetProperty("baseMin").GetDecimal(); max = r.GetProperty("baseMax").GetDecimal(); }
        var share = total == 0 ? 0 : b / total * 100;
        return Done(new { baseWeight = b, goalWeight = g, total, count = set.Count, baseShare = share, range = min == null ? null : new { min, max }, splitWarning = min != null && total > 0 && (share < min || share > max), countWarning = set.Count > 8 });
    }

    [HttpGet("{key}")]
    public async Task<IActionResult> Detail(string key, int? cycle)
    {
        var me = await Me();
        if (me.IsLocal) throw ApiException.Forbidden();
        await using var c = await Db.Open();
        var d = await CycleData.Load(c, cycle);
        var k = d.KpiOf(key);
        var t = d.Current(k.Id);
        var last = d.OpenMonth?.Seq ?? d.LastClosed?.Seq ?? 0;
        var history = await c.QueryAsync<(DateTime At, string? User, string Action, string? Note)>(
            "SELECT occurred_at, username, action, note FROM audit_log WHERE entity_type = 'kpi' AND entity_id = @id ORDER BY occurred_at DESC, id DESC LIMIT 30", new { id = k.Id.ToString() });
        var files = await c.QueryAsync<(long Id, string Name, int Seq)>("""
            SELECT f.id, f.file_name, p.seq FROM attachment f JOIN kpi_actual a ON a.id = f.owner_id JOIN period p ON p.id = a.period_id
            WHERE f.owner_type = 'actual' AND f.is_active = 1 AND a.kpi_id = @id ORDER BY p.seq, f.id
            """, new { id = k.Id });
        var readable = d.CanRead(me, k.OrgUnitId);
        return Done(new
        {
            kpi = Row(d, k), k.Definition, k.Formula, k.CreatedBy, parentKpiId = k.ParentKpiId,
            canApprove = k.Status == "submitted" && d.CanReview(me, k.OrgUnitId) && k.CreatedBy != me.Username,
            canEdit = k.Status is "draft" or "returned" && me.OwnsUnit(k.OrgUnitId),
            milestones = t?.Milestones,
            chain = d.Chain(k).Select(x => new { x.Id, x.Code }),
            months = Enumerable.Range(1, last).Where(m => d.Collects(k, m)).Select(m =>
            {
                var v = d.MonthValue(k, m);
                return new { month = m, v.Value, v.Target, v.Achievement, v.Rag, comment = readable ? d.Result(k, m)?.Comment : null };
            }),
            targets = d.Targets[k.Id].Where(x => x.ApprovedAt != null).Select(x => new { x.Version, x.Target, x.Weight, x.ApprovedBy, approvedAt = x.ApprovedAt?.ToString("yyyy-MM-dd") }),
            files = readable ? files.Select(f => new { f.Id, f.Name, month = f.Seq }) : null,
            history = history.Select(h => new { at = Stamp(h.At), h.User, h.Action, h.Note })
        });
    }

    private void Validate(CycleData d, KpiBody b, UnitRow unit, long? selfId, out StrategyRow? strategy)
    {
        var e = new Dictionary<string, string>();
        void Err(string f, string th, string en) => e.TryAdd(f, T(th, en));
        if (string.IsNullOrWhiteSpace(b.NameTh)) Err("nameTh", "ใส่ชื่อ KPI ภาษาไทย", "Enter the Thai KPI name");
        if (b.NameTh?.Length > 300 || b.NameEn?.Length > 300) Err("nameTh", "ชื่อยาวเกิน 300 ตัวอักษร", "The name is longer than 300 characters");
        if (b.Unit?.Length > 30) Err("unit", "หน่วยวัดยาวเกิน 30 ตัวอักษร", "The unit is longer than 30 characters");
        if (b.Direction is not ("up" or "down" or "range" or "pass")) Err("direction", "เลือกทิศทาง", "Choose a direction");
        if (b.Aggregation is not ("avg" or "last" or "sum")) Err("aggregation", "เลือกวิธีรวมผล", "Choose how months are combined");
        if (b.Source is not ("manual" or "erp" or "excel")) Err("source", "เลือกแหล่งข้อมูล", "Choose a data source");
        if (b.Layer is not ("base" or "goal")) Err("layer", "เลือกประเภท KPI", "Choose the KPI layer");
        if (b.Direction is "up" or "down")
        {
            if (b.Baseline == null) Err("baseline", "ใส่ค่าฐานเป็นตัวเลข", "Enter the baseline as a number");
            if (b.Target is not { } t) Err("target", "ใส่เป้าเป็นตัวเลข", "Enter the target as a number");
            else if (t < 0) Err("target", "เป้าต้องไม่ติดลบ เพราะคำนวณความสำเร็จไม่ได้", "The target cannot be negative: achievement could not be calculated");
        }
        if (b.Direction == "range" && (b.TargetLow == null || b.TargetHigh == null || b.TargetLow > b.TargetHigh)) Err("target", "ใส่ช่วงเป้า ต่ำสุดถึงสูงสุด", "Enter the target range, low to high");
        if (b.Milestones != null && (b.Milestones.Length != 12 || b.Milestones.Any(m => m < 0))) Err("milestones", "เป้ารายเดือนต้องครบ 12 เดือน และไม่ติดลบ", "Monthly targets need 12 values, none negative");
        if (b.Weight is < 0 or > 100) Err("weight", "น้ำหนักต้องอยู่ระหว่าง 0 ถึง 100", "The weight must be between 0 and 100");
        strategy = null;
        if (!string.IsNullOrEmpty(b.Strategy) && (strategy = d.Strategies.FirstOrDefault(s => s.Code == b.Strategy)) == null) Err("parent", "ไม่พบกลยุทธ์นี้", "This strategy does not exist");
        if (b.ParentKpiId is { } pid)
        {
            var p = d.Kpis.FirstOrDefault(k => k.Id == pid);
            if (p == null || p.Status != "approved") Err("parent", "ไม่พบ KPI หลักที่อนุมัติแล้ว", "The parent KPI does not exist or is not approved");
            else if (selfId != null && d.Chain(p).Any(x => x.Id == selfId)) Err("parent", "เชื่อมวนกลับมาที่ตัวเองไม่ได้", "A KPI cannot be linked under itself");
        }
        if (b.Submit && b.Layer == "goal" && strategy == null && b.ParentKpiId == null)
            Err("parent", "เลือก KPI บริษัทหรือกลยุทธ์ที่ KPI นี้ช่วย KPI ที่ไม่เชื่อมโยงอนุมัติไม่ได้", "Choose the company KPI or strategy this KPI serves. Unlinked KPIs cannot be approved.");
        if (e.Count > 0) throw ApiException.Bad("ข้อมูลยังไม่ครบ: " + string.Join(" · ", e.Values), "Please check: " + string.Join(" · ", e.Values), e);
    }

    private static object TargetArgs(KpiBody b, long kpiId, string user) => new
    {
        kpiId, user, baseline = b.Baseline, target = b.Direction is "up" or "down" ? b.Target : null, low = b.Direction == "range" ? b.TargetLow : null,
        high = b.Direction == "range" ? b.TargetHigh : null, weight = b.Weight ?? 0, ms = b.Milestones == null ? null : JsonSerializer.Serialize(b.Milestones)
    };

    [HttpPost]
    public async Task<IActionResult> Create(KpiBody b, int? cycle)
    {
        var me = await Me();
        var code = await Db.Tx(async (c, tx) =>
        {
            var d = await CycleData.Load(c, cycle, tx);
            var u = d.UnitOf(b.OrgUnit);
            if (!me.OwnsUnit(u.Id)) throw ApiException.Forbidden("เฉพาะเจ้าของ KPI ของหน่วยงานนี้เสนอ KPI ได้", "Only this unit's KPI owner can propose a KPI.");
            if (d.Cycle.Status is "closed" or "locked") throw ApiException.Conflict("รอบปีนี้ปิดแล้ว", "This cycle is closed.");
            Validate(d, b, u, null, out var s);
            // Lock the unit row so two proposals cannot take the same running number.
            await c.ExecuteAsync("SELECT id FROM org_unit WHERE id = @id FOR UPDATE", new { id = u.Id }, tx);
            var codes = await c.QueryAsync<string>("SELECT code FROM kpi WHERE cycle_id = @cid AND code LIKE @p", new { cid = d.Cycle.Id, p = u.Code + "-%" }, tx);
            var n = codes.Select(x => int.TryParse(x[(u.Code.Length + 1)..], out var i) ? i : 0).DefaultIfEmpty(0).Max() + 1;
            var newCode = $"{u.Code}-{n:00}";
            var id = await c.ExecuteScalarAsync<long>("""
                INSERT INTO kpi (cycle_id, code, name, name_th, org_unit_id, definition, formula, unit, direction, aggregation, source, status, layer, parent_kpi_id, strategy_id, created_by)
                VALUES (@cid, @newCode, @en, @th, @unitId, @Definition, @Formula, @Unit, @Direction, @Aggregation, @Source, @status, @Layer, @ParentKpiId, @sid, @user);
                SELECT LAST_INSERT_ID();
                """, new
            {
                cid = d.Cycle.Id, newCode, th = b.NameTh!.Trim(), en = string.IsNullOrWhiteSpace(b.NameEn) ? b.NameTh.Trim() : b.NameEn.Trim(), unitId = u.Id, b.Definition, b.Formula,
                Unit = string.IsNullOrWhiteSpace(b.Unit) ? "%" : b.Unit.Trim(), b.Direction, b.Aggregation, b.Source, status = b.Submit ? "submitted" : "draft", b.Layer,
                ParentKpiId = s == null ? b.ParentKpiId : null, sid = s?.Id, user = me.Username
            }, tx);
            await c.ExecuteAsync("""
                INSERT INTO kpi_target (kpi_id, version, baseline, target, target_low, target_high, weight, milestones_json, created_by)
                VALUES (@kpiId, 1, @baseline, @target, @low, @high, @weight, @ms, @user)
                """, TargetArgs(b, id, me.Username), tx);
            await Log(c, tx, me, b.Submit ? "submit" : "create", "kpi", id, $"{(b.Submit ? "เสนอ KPI ใหม่" : "สร้างร่าง KPI")} {newCode} {b.NameTh}", after: b);
            return newCode;
        });
        return Done(new { code }, b.Submit ? T("ส่งเพื่ออนุมัติแล้ว", "Sent for approval.") : T("บันทึกร่างแล้ว", "Draft saved."));
    }

    [HttpPut("{id:long}")]
    public async Task<IActionResult> Update(long id, KpiBody b, int? cycle)
    {
        var me = await Me();
        await Db.Tx(async (c, tx) =>
        {
            var (d, k) = await Locked(c, tx, id, cycle, b.UpdatedAt);
            if (!me.OwnsUnit(k.OrgUnitId)) throw ApiException.Forbidden();
            if (k.Status is not ("draft" or "returned")) throw ApiException.Conflict("แก้ไขได้เฉพาะร่างหรือ KPI ที่ถูกส่งกลับ", "Only a draft or a returned KPI can be edited.");
            Validate(d, b, d.UnitById(k.OrgUnitId), id, out var s);
            await c.ExecuteAsync("""
                UPDATE kpi SET name = @en, name_th = @th, definition = @Definition, formula = @Formula, unit = @Unit, direction = @Direction, aggregation = @Aggregation,
                  source = @Source, status = @status, layer = @Layer, parent_kpi_id = @pid, strategy_id = @sid, updated_by = @user, updated_at = NOW() WHERE id = @id
                """, new
            {
                id, th = b.NameTh!.Trim(), en = string.IsNullOrWhiteSpace(b.NameEn) ? b.NameTh.Trim() : b.NameEn.Trim(), b.Definition, b.Formula, Unit = string.IsNullOrWhiteSpace(b.Unit) ? "%" : b.Unit.Trim(),
                b.Direction, b.Aggregation, b.Source, status = b.Submit ? "submitted" : k.Status, b.Layer, pid = s == null ? b.ParentKpiId : null, sid = s?.Id, user = me.Username
            }, tx);
            await c.ExecuteAsync("""
                UPDATE kpi_target SET baseline = @baseline, target = @target, target_low = @low, target_high = @high, weight = @weight, milestones_json = @ms, updated_by = @user
                WHERE kpi_id = @kpiId AND version = 1 AND approved_at IS NULL
                """, TargetArgs(b, id, me.Username), tx);
            await Log(c, tx, me, b.Submit ? "submit" : "update", "kpi", id, $"{(b.Submit ? "แก้ไขและเสนอ KPI" : "แก้ไขร่าง KPI")} {k.Code}", Row(d, k), b);
        });
        return Done(null, b.Submit ? T("ส่งเพื่ออนุมัติแล้ว", "Sent for approval.") : T("บันทึกร่างแล้ว", "Draft saved."));
    }

    private static async Task<(CycleData, KpiRow)> Locked(MySqlConnection c, MySqlTransaction tx, long id, int? cycle, string? updatedAt)
    {
        // The lock comes first, so the data read after it is current.
        await c.ExecuteAsync("SELECT id FROM kpi WHERE id = @id FOR UPDATE", new { id }, tx);
        var d = await CycleData.Load(c, cycle, tx);
        var k = d.KpiOf(id.ToString());
        if (updatedAt != null && updatedAt != Stamp(k.UpdatedAt)) throw ApiException.Conflict("KPI นี้ถูกแก้ไขหลังจากที่คุณเปิดดู โหลดหน้าใหม่แล้วลองอีกครั้ง", "This KPI changed since you opened it. Reload and try again.");
        return (d, k);
    }

    [HttpPost("{id:long}/approve")]
    public async Task<IActionResult> Approve(long id, CommentBody b, int? cycle)
    {
        var me = await Me();
        await Db.Tx(async (c, tx) =>
        {
            var (d, k) = await Locked(c, tx, id, cycle, b.UpdatedAt);
            if (!d.CanReview(me, k.OrgUnitId)) throw ApiException.Forbidden("คุณไม่มีสิทธิ์อนุมัติ KPI ของหน่วยงานนี้", "You are not allowed to approve this unit's KPIs.");
            if (k.CreatedBy == me.Username) throw ApiException.Forbidden("ผู้เสนออนุมัติ KPI ของตัวเองไม่ได้", "You cannot approve a KPI you proposed.");
            if (k.Status != "submitted") throw ApiException.Conflict("KPI นี้ไม่ได้อยู่ในสถานะรออนุมัติ", "This KPI is not waiting for approval.");
            if (k.Layer == "goal" && d.StrategyOf(k) == null) throw ApiException.Bad("KPI เป้าหมายที่ไม่เชื่อมกับกลยุทธ์อนุมัติไม่ได้", "A Goal KPI with no link to a strategy cannot be approved.");
            await c.ExecuteAsync("UPDATE kpi SET status = 'approved', updated_by = @u, updated_at = NOW() WHERE id = @id", new { id, u = me.Username }, tx);
            await c.ExecuteAsync("UPDATE kpi_target SET approved_by = @u, approved_at = @now WHERE kpi_id = @id AND version = 1", new { id, u = me.Username, now = Clock.Now }, tx);
            await Log(c, tx, me, "approve", "kpi", id, $"อนุมัติ KPI {k.Code}" + (string.IsNullOrWhiteSpace(b.Comment) ? "" : $": {b.Comment}"));
        });
        return Done(null, T("อนุมัติแล้ว", "Approved."));
    }

    [HttpPost("{id:long}/return")]
    public async Task<IActionResult> Return(long id, CommentBody b, int? cycle)
    {
        var me = await Me();
        if (string.IsNullOrWhiteSpace(b.Comment)) throw ApiException.Bad("ใส่เหตุผลที่ส่งกลับ เพื่อให้เจ้าของแก้ไขได้ถูก", "Enter why it is returned, so the owner knows what to change.");
        await Db.Tx(async (c, tx) =>
        {
            var (d, k) = await Locked(c, tx, id, cycle, b.UpdatedAt);
            if (!d.CanReview(me, k.OrgUnitId)) throw ApiException.Forbidden();
            if (k.Status != "submitted") throw ApiException.Conflict("KPI นี้ไม่ได้อยู่ในสถานะรออนุมัติ", "This KPI is not waiting for approval.");
            await c.ExecuteAsync("UPDATE kpi SET status = 'returned', updated_by = @u, updated_at = NOW() WHERE id = @id", new { id, u = me.Username }, tx);
            await Log(c, tx, me, "return", "kpi", id, $"ส่งกลับให้แก้ไข {k.Code}: {b.Comment}");
        });
        return Done(null, T("ส่งกลับให้เจ้าของแก้ไขแล้ว", "Returned to the owner for changes."));
    }
}
