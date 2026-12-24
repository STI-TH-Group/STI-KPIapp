using System.Text.Json;
using Dapper;
using MySqlConnector;
using STI.Kpi.Api.Auth;
using STI.Kpi.Api.Common;
using STI.Kpi.Api.Features.Scoring;

namespace STI.Kpi.Api.Features;

public class CycleRow { public long Id { get; set; } public int Year { get; set; } public string Status { get; set; } = ""; }
public class RuleRow { public decimal GreenMin { get; set; } public decimal AmberMin { get; set; } public decimal Cap { get; set; } public string BandsJson { get; set; } = "[]"; public string? LayerSplitJson { get; set; } }
public class UnitRow { public long Id { get; set; } public string Code { get; set; } = ""; public string Name { get; set; } = ""; public string NameTh { get; set; } = ""; public long? ParentId { get; set; } public string Level { get; set; } = ""; }
public class StrategyRow { public long Id { get; set; } public string Code { get; set; } = ""; public string Name { get; set; } = ""; public string NameTh { get; set; } = ""; }
public class PeriodRow { public long Id { get; set; } public string Kind { get; set; } = ""; public int Seq { get; set; } public DateTime StartsOn { get; set; } public DateTime? EntryDueOn { get; set; } public string Status { get; set; } = ""; }
public class KpiRow
{
    public long Id { get; set; } public string Code { get; set; } = ""; public string Name { get; set; } = ""; public string NameTh { get; set; } = "";
    public long OrgUnitId { get; set; } public string? Definition { get; set; } public string? Formula { get; set; } public string? Unit { get; set; }
    public string Direction { get; set; } = "up"; public string Aggregation { get; set; } = "avg"; public string Frequency { get; set; } = "monthly";
    public string Source { get; set; } = "manual"; public string Status { get; set; } = "draft"; public string Layer { get; set; } = "goal";
    public long? ParentKpiId { get; set; } public long? StrategyId { get; set; } public string? BaseKpiCode { get; set; }
    public string CreatedBy { get; set; } = ""; public DateTime CreatedAt { get; set; } public DateTime UpdatedAt { get; set; }
}
public class TargetRow
{
    public long Id { get; set; } public long KpiId { get; set; } public int Version { get; set; } public decimal? Baseline { get; set; } public decimal? Target { get; set; }
    public decimal? TargetLow { get; set; } public decimal? TargetHigh { get; set; } public decimal? Weight { get; set; } public string? MilestonesJson { get; set; }
    public string? ApprovedBy { get; set; } public DateTime? ApprovedAt { get; set; }
    private decimal[]? _ms;
    public decimal[]? Milestones => MilestonesJson == null ? null : _ms ??= JsonSerializer.Deserialize<decimal[]>(MilestonesJson);
    /// <summary>The month's target (1-12): the milestone if there is one.</summary>
    public decimal? For(int month) => Milestones is { Length: 12 } m ? m[month - 1] : Target;
}
public class ActualRow
{
    public long KpiId { get; set; } public long PeriodId { get; set; } public decimal? Value { get; set; } public bool? IsPass { get; set; }
    public string? Rag { get; set; } public decimal? Achievement { get; set; } public string? Comment { get; set; } public string Source { get; set; } = "";
    public string EnteredBy { get; set; } = ""; public DateTime EnteredAt { get; set; }
    public decimal? Number => Value ?? (IsPass is { } p ? (p ? 1 : 0) : null);
}
public record PeriodValue(decimal? Value, decimal? Target, decimal? Achievement, string? Rag, int? Score, int Month);

/// <summary>
/// One cycle loaded in one go (about 300 KPIs x 12 months), with the calculations every screen shares.
/// </summary>
public class CycleData
{
    public required CycleRow Cycle { get; init; }
    public required Rules Rules { get; init; }
    public string? LayerSplitJson { get; init; }
    public required List<UnitRow> Units { get; init; }
    public required List<StrategyRow> Strategies { get; init; }
    public required List<PeriodRow> Periods { get; init; }
    public required List<KpiRow> Kpis { get; init; }
    public required ILookup<long, TargetRow> Targets { get; init; }
    public required Dictionary<(long Kpi, long Period), ActualRow> Actuals { get; init; }
    public required HashSet<(long Unit, long Period)> Sent { get; init; }

    public static async Task<CycleData> Load(MySqlConnection c, int? year, MySqlTransaction? tx = null)
    {
        var cycle = await c.QueryFirstOrDefaultAsync<CycleRow>(
            year == null ? "SELECT id, year, status FROM cycle WHERE is_active = 1 ORDER BY (status = 'open') DESC, year DESC LIMIT 1"
                         : "SELECT id, year, status FROM cycle WHERE is_active = 1 AND year = @year", new { year }, tx)
            ?? throw ApiException.NotFound("ไม่พบรอบปีนี้", "This cycle does not exist.");
        var p = new { id = cycle.Id };
        var rule = await c.QueryFirstOrDefaultAsync<RuleRow>(
            "SELECT * FROM scoring_rule WHERE cycle_id = @id AND is_active = 1", p, tx);
        var kpis = (await c.QueryAsync<KpiRow>("SELECT * FROM kpi WHERE cycle_id = @id AND is_active = 1 ORDER BY code", p, tx)).ToList();
        return new CycleData
        {
            Cycle = cycle,
            Rules = rule is { } r ? new Rules(r.GreenMin, r.AmberMin, r.Cap, JsonSerializer.Deserialize<List<Band>>(r.BandsJson, JsonSerializerOptions.Web)!) : Rules.Default,
            LayerSplitJson = rule?.LayerSplitJson,
            Units = (await c.QueryAsync<UnitRow>("SELECT id, code, name, name_th, parent_id, level FROM org_unit WHERE is_active = 1 ORDER BY id", null, tx)).ToList(),
            Strategies = (await c.QueryAsync<StrategyRow>("SELECT id, code, name, name_th FROM strategy WHERE cycle_id = @id AND is_active = 1 ORDER BY code", p, tx)).ToList(),
            Periods = (await c.QueryAsync<PeriodRow>("SELECT id, kind, seq, starts_on, entry_due_on, status FROM period WHERE cycle_id = @id AND is_active = 1 ORDER BY kind, seq", p, tx)).ToList(),
            Kpis = kpis,
            Targets = (await c.QueryAsync<TargetRow>("SELECT t.* FROM kpi_target t JOIN kpi k ON k.id = t.kpi_id WHERE k.cycle_id = @id AND t.is_active = 1 ORDER BY t.version", p, tx)).ToLookup(t => t.KpiId),
            Actuals = (await c.QueryAsync<ActualRow>("SELECT a.* FROM kpi_actual a JOIN kpi k ON k.id = a.kpi_id WHERE k.cycle_id = @id AND a.is_active = 1", p, tx)).ToDictionary(a => (a.KpiId, a.PeriodId)),
            Sent = (await c.QueryAsync<(long, long)>("SELECT s.org_unit_id, s.period_id FROM entry_submission s JOIN period p ON p.id = s.period_id WHERE p.cycle_id = @id AND s.is_active = 1", p, tx)).ToHashSet()
        };
    }

    public UnitRow UnitOf(string? code) => Units.FirstOrDefault(u => u.Code == code) ?? throw ApiException.NotFound("ไม่พบหน่วยงานนี้", "This unit does not exist.");
    public UnitRow UnitById(long id) => Units.First(u => u.Id == id);
    public KpiRow KpiOf(string idOrCode) =>
        Kpis.FirstOrDefault(k => long.TryParse(idOrCode, out var id) ? k.Id == id : k.Code == idOrCode) ?? throw ApiException.NotFound("ไม่พบ KPI นี้", "This KPI does not exist.");
    public PeriodRow? Month(int m) => Periods.FirstOrDefault(p => p.Kind == "month" && p.Seq == m);
    public PeriodRow MonthOrThrow(int m) => Month(m) ?? throw ApiException.NotFound("ยังไม่ได้สร้างงวดของปีนี้", "The periods of this cycle have not been created yet.");
    public PeriodRow? OpenMonth => Periods.Where(p => p.Kind == "month" && p.Status == "open").MaxBy(p => p.Seq);
    public PeriodRow? LastClosed => Periods.Where(p => p.Kind == "month" && p.Status is "closed" or "locked").MaxBy(p => p.Seq);

    /// <summary>Highest approved version, or the newest draft while nothing is approved.</summary>
    public TargetRow? Current(long kpiId) => Targets[kpiId].LastOrDefault(t => t.ApprovedAt != null) ?? Targets[kpiId].LastOrDefault();

    /// <summary>First month a KPI collects results: the month of its first approval, or January when approved in Q1 (set-up season).</summary>
    public int FirstMonth(KpiRow k)
    {
        var at = Targets[k.Id].FirstOrDefault(t => t.ApprovedAt != null)?.ApprovedAt;
        if (at is not { } d) return 13;
        if (d.Year < Cycle.Year || (d.Year == Cycle.Year && d.Month <= 3)) return 1;
        return d.Year > Cycle.Year ? 13 : d.Month;
    }

    /// <summary>The target in force in a month. A changed target applies from the month it was approved, never backwards.</summary>
    public TargetRow? TargetIn(KpiRow k, int month)
    {
        var approved = Targets[k.Id].Where(t => t.ApprovedAt != null).ToList();
        if (approved.Count == 0) return Current(k.Id);
        var monthEnd = new DateTime(Cycle.Year, month, 1).AddMonths(1);
        return approved.LastOrDefault(t => t.ApprovedAt < monthEnd) ?? approved[0];
    }

    public bool Collects(KpiRow k, int month) => k.Status == "approved" && month >= FirstMonth(k);

    /// <summary>The stored result. Manual results of an open month count only once the unit has sent them.</summary>
    public ActualRow? Result(KpiRow k, int month, bool includeDraft = false)
    {
        if (Month(month) is not { } p || !Actuals.TryGetValue((k.Id, p.Id), out var a) || a.Number == null) return null;
        return includeDraft || a.Source == "erp" || p.Status != "open" || Sent.Contains((k.OrgUnitId, p.Id)) ? a : null;
    }

    public PeriodValue MonthValue(KpiRow k, int month)
    {
        var a = Result(k, month);
        return new(a?.Number, TargetIn(k, month)?.For(month), a?.Achievement, a?.Rag, ScoringService.Score(a?.Achievement, Rules), month);
    }

    /// <summary>A quarter or year value: average, latest or sum of the months that have data.</summary>
    public PeriodValue Over(KpiRow k, IEnumerable<int> months)
    {
        var ms = months.ToList();
        var got = ms.Select(m => (M: m, V: Result(k, m)?.Number)).Where(x => x.V != null).ToList();
        if (got.Count == 0) return new(null, TargetIn(k, ms[^1])?.For(ms[^1]), null, null, null, ms[^1]);
        var last = got[^1].M;
        var t = TargetIn(k, last);
        decimal? v = k.Aggregation switch { "last" => got[^1].V, "sum" => got.Sum(x => x.V), _ => got.Average(x => x.V) };
        // A summed KPI is compared with the summed targets of the same months.
        var target = k.Aggregation == "sum" ? got.Sum(x => TargetIn(k, x.M)?.For(x.M)) : t?.For(last);
        var ach = ScoringService.Achievement(k.Direction, v, target, t?.TargetLow, t?.TargetHigh, Rules);
        return new(v, target, ach, ScoringService.Rag(ach, Rules), ScoringService.Score(ach, Rules), last);
    }

    public IEnumerable<KpiRow> UnitKpis(long unitId, IEnumerable<int> months)
    {
        var last = months.Max();
        return Kpis.Where(k => k.OrgUnitId == unitId && Collects(k, last));
    }

    public decimal WeightOf(KpiRow k, int month) => TargetIn(k, month)?.Weight ?? 0;

    public StrategyRow? StrategyOf(KpiRow k)
    {
        var seen = new HashSet<long>();
        for (var x = k; x != null && seen.Add(x.Id); x = Kpis.FirstOrDefault(p => p.Id == x.ParentKpiId))
            if (x.StrategyId != null) return Strategies.FirstOrDefault(s => s.Id == x.StrategyId);
        return null;
    }

    public List<KpiRow> Chain(KpiRow k)
    {
        var chain = new List<KpiRow>();
        for (var x = k; x != null && !chain.Contains(x); x = Kpis.FirstOrDefault(p => p.Id == x.ParentKpiId)) chain.Add(x);
        return chain;
    }

    // ── Permissions that depend on the unit tree ──

    /// <summary>Team KPI: its reviewer or the division's; division KPI: Council; company KPI: Executive. The Council and the MD may act on any lower level.</summary>
    public bool CanReview(Caller me, long unitId)
    {
        if (me.IsLocal) return false;
        var u = UnitById(unitId);
        if (me.IsExec) return true;
        if (u.Level == "company") return false;
        return me.IsCouncil || me.Reviews.Contains(u.Id) || (u.ParentId is { } p && UnitById(p).Level != "company" && me.Reviews.Contains(p));
    }

    public bool CanRead(Caller me, long unitId) =>
        !me.IsLocal && (me.SeesAll || me.Owns.Contains(unitId) || me.Member.Contains(unitId) || me.EntryKpis.ContainsValue(unitId) || CanReview(me, unitId));

    public void DemandRead(Caller me, UnitRow u)
    {
        if (!CanRead(me, u.Id)) throw ApiException.Forbidden("คุณไม่มีสิทธิ์ดูข้อมูลของหน่วยงานนี้", "You are not allowed to see this unit's data.");
    }
}
