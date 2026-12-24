using Dapper;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using STI.Kpi.Api.Auth;
using STI.Kpi.Api.Common;

namespace STI.Kpi.Api.Features;

/// <summary>What the shell needs once per page: who I am, the cycle, units, periods, rules and the menu badges.</summary>
[Route("api")]
public class MetaController(Db db, CallerAccessor caller, AppClock clock) : KpiControllerBase(db, caller, clock)
{
    [HttpGet("health"), AllowAnonymous]
    public async Task<IActionResult> Health()
    {
        var ok = true;
        try { await using var c = await Db.Open(); await c.ExecuteScalarAsync<int>("SELECT 1"); } catch (MySqlConnector.MySqlException) { ok = false; }
        var data = new { database = ok ? "ok" : "down", dw = "not_configured", sso = "not_configured" };
        return ok ? Done(data) : StatusCode(503, new ApiResponse(false, "database down", data));
    }

    [HttpGet("meta")]
    public async Task<IActionResult> Meta(int? cycle)
    {
        var me = await Me();
        await using var c = await Db.Open();
        var d = await CycleData.Load(c, cycle);
        var cycles = await c.QueryAsync<int>("SELECT year FROM cycle WHERE is_active = 1 ORDER BY year DESC");
        var open = d.OpenMonth;
        var teams = d.Units.Where(u => u.Level == "team" && d.Kpis.Any(k => k.OrgUnitId == u.Id && k.Status == "approved")).ToList();
        return Done(new
        {
            me = new
            {
                me.Username, me.FullName, me.AuthType, isAdmin = me.IsAdmin, isLocal = me.IsLocal, isExec = me.IsExec, isCouncil = me.IsCouncil,
                canApprove = !me.IsLocal && d.Units.Any(u => d.CanReview(me, u.Id)),
                canDecideBase = me.IsExec || me.IsCouncil
            },
            cycle = d.Cycle.Year, cycleStatus = d.Cycle.Status, cycles,
            today = Clock.Today.ToString("yyyy-MM-dd"), isDemo = Clock.IsDemo,
            rules = d.Rules,
            openMonth = open?.Seq, lastClosed = d.LastClosed?.Seq,
            periods = d.Periods.Select(p => new { p.Id, p.Kind, p.Seq, p.Status, due = p.EntryDueOn?.ToString("yyyy-MM-dd") }),
            strategies = d.Strategies.Select(s => new { s.Id, s.Code, th = s.NameTh, en = s.Name }),
            units = d.Units.Select(u => new
            {
                u.Id, u.Code, th = u.NameTh, en = u.Name, u.Level, parent = u.ParentId is { } p ? d.Units.FirstOrDefault(x => x.Id == p)?.Code : null,
                canRead = d.CanRead(me, u.Id), canEnter = me.CanEnterUnit(u.Id), owns = me.OwnsUnit(u.Id), canReview = d.CanReview(me, u.Id),
                hasKpis = d.Kpis.Any(k => k.OrgUnitId == u.Id && k.Status == "approved")
            }),
            pending = d.Kpis.Count(k => k.Status == "submitted" && d.CanReview(me, k.OrgUnitId)),
            late = open == null ? 0 : teams.Count(t => !d.Sent.Contains((t.Id, open.Id)))
        });
    }
}
