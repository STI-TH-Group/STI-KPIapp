using Microsoft.AspNetCore.Mvc;
using STI.Kpi.Api.Auth;
using STI.Kpi.Api.Common;
using STI.Kpi.Api.Features.Scoring;

namespace STI.Kpi.Api.Features;

[Route("api/boards")]
public class BoardController(Db db, CallerAccessor caller, AppClock clock) : KpiControllerBase(db, caller, clock)
{
    /// <summary>Open to every signed-in member of staff.</summary>
    [HttpGet("company")]
    public async Task<IActionResult> Company(int? cycle, int month, string? layer)
    {
        if ((await Me()).IsLocal) throw ApiException.Forbidden();
        await using var c = await Db.Open();
        var d = await CycleData.Load(c, cycle);
        var period = d.MonthOrThrow(month);
        var kpis = d.Kpis.Where(k => d.Collects(k, month) && (string.IsNullOrEmpty(layer) || k.Layer == layer))
            .Select(k => new { K = k, V = d.MonthValue(k, month) }).ToList();
        var teams = d.Units.Where(u => u.Level == "team" && kpis.Any(x => x.K.OrgUnitId == u.Id)).ToList();
        var sent = teams.Count(t => d.Sent.Contains((t.Id, period.Id)));
        return Done(new
        {
            month, status = period.Status, due = period.EntryDueOn?.ToString("yyyy-MM-dd"),
            counts = new { green = kpis.Count(x => x.V.Rag == "green"), amber = kpis.Count(x => x.V.Rag == "amber"), red = kpis.Count(x => x.V.Rag == "red"), none = kpis.Count(x => x.V.Rag == null) },
            sent, teamCount = teams.Count,
            kpis = kpis.Select(x => new
            {
                x.K.Id, x.K.Code, th = x.K.NameTh, en = x.K.Name, x.K.Unit, x.K.Layer, orgUnit = d.UnitById(x.K.OrgUnitId).Code,
                strategy = d.StrategyOf(x.K)?.Code, x.V.Value, x.V.Target, x.V.Rag
            }),
            teams = teams.Select(t => new
            {
                t.Code, sent = d.Sent.Contains((t.Id, period.Id)), overdue = period.EntryDueOn is { } due && Clock.Today > due,
                score = ScoringService.Weighted(kpis.Where(x => x.K.OrgUnitId == t.Id).Select(x => (d.WeightOf(x.K, month), (decimal?)x.V.Score)))
            })
        });
    }
}
