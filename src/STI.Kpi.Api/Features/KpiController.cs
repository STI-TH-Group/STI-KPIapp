using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using STI.Kpi.Api.Auth;
using STI.Kpi.Api.Common;

namespace STI.Kpi.Api.Features;

[ApiController, Authorize]
public abstract class KpiControllerBase(Db db, CallerAccessor caller, AppClock clock) : ControllerBase
{
    protected Db Db => db;
    protected AppClock Clock => clock;
    protected Task<Caller> Me() => caller.Get();
    protected string? Ip => HttpContext.Connection.RemoteIpAddress?.ToString();
    protected string T(string th, string en) => Lang.IsEn(HttpContext) ? en : th;
    protected IActionResult Done(object? data = null, string? message = null, Pagination? page = null) => Ok(new ApiResponse(true, message, data, page));

    protected Task Log(MySqlConnector.MySqlConnection c, MySqlConnector.MySqlTransaction? tx, Caller me, string action, string entity, object id, string note, object? before = null, object? after = null) =>
        Audit.Log(c, tx, clock.Now, me.Username, me.AuthType, action, entity, id, note, before, after, Ip);
}
