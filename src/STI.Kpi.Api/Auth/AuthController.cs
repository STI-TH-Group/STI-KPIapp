using System.Collections.Concurrent;
using Dapper;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using STI.Kpi.Api.Common;
using STI.Kpi.Api.Features;

namespace STI.Kpi.Api.Auth;

public class LocalUserRow { public string Username { get; set; } = ""; public string? DisplayName { get; set; } public string PasswordHash { get; set; } = ""; }
public record LoginBody(string? Username, string? Password);

[Route("api/auth")]
public class AuthController(Db db, CallerAccessor caller, AppClock clock, SessionService sessions, IConfiguration cfg, IWebHostEnvironment env)
    : KpiControllerBase(db, caller, clock)
{
    private static readonly ConcurrentDictionary<string, List<DateTime>> Attempts = new();
    private static readonly TimeSpan Window = TimeSpan.FromMinutes(15);
    private bool DevMode => env.IsDevelopment() && cfg["Auth:Mode"] == "dev";

    [HttpGet("options"), AllowAnonymous]
    public IActionResult Options() => Done(new { mode = cfg["Auth:Mode"], devUsers = DevMode ? DevUsers.All : null });

    [HttpPost("dev-login"), AllowAnonymous]
    public async Task<IActionResult> DevLogin(LoginBody b)
    {
        if (!DevMode) throw ApiException.NotFound();
        var u = DevUsers.All.FirstOrDefault(x => x.Username == b.Username) ?? throw ApiException.NotFound();
        var (token, exp) = await sessions.Start(u.Username, u.Th, "DEV", u.Roles, Ip);
        return Done(new { token, expires = exp });
    }

    /// <summary>local_user only: never an AD account. 5 attempts per 15 minutes per address; every attempt is audited.</summary>
    [HttpPost("local-login"), AllowAnonymous]
    public async Task<IActionResult> LocalLogin(LoginBody b)
    {
        var user = b.Username?.Trim() ?? "";
        var list = Attempts.GetOrAdd(Ip ?? "?", _ => []);
        lock (list)
        {
            list.RemoveAll(t => DateTime.UtcNow - t > Window);
            if (list.Count >= 5) throw new ApiException(429, "ลองผิดหลายครั้งเกินไป รอ 15 นาทีแล้วลองใหม่", "Too many attempts. Wait 15 minutes and try again.");
            list.Add(DateTime.UtcNow);
        }
        await using var c = await Db.Open();
        var row = await c.QueryFirstOrDefaultAsync<LocalUserRow>(
            "SELECT username, display_name, password_hash FROM local_user WHERE username = @user AND is_active = 1", new { user });
        var ok = row is { } r && PasswordHasher.Verify(b.Password ?? "", r.PasswordHash);
        await Audit.Log(c, null, Clock.Now, user.Length > 100 ? user[..100] : user, "LOCAL", ok ? "login_ok" : "login_fail", "local_user", null, ok ? "เข้าสู่ระบบผู้ดูแล" : "เข้าสู่ระบบผู้ดูแลไม่สำเร็จ", ip: Ip);
        if (!ok) throw new ApiException(401, "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง", "Wrong username or password.");
        lock (list) list.Clear();
        await c.ExecuteAsync("UPDATE local_user SET last_login_at = NOW() WHERE username = @user", new { user });
        var (token, exp) = await sessions.Start(row!.Username, row.DisplayName ?? user, "LOCAL", ["localadmin"], Ip);
        return Done(new { token, expires = exp });
    }

    [HttpPost("logout")]
    public async Task<IActionResult> Logout()
    {
        await sessions.Revoke((await Me()).Jti);
        return Done();
    }
}
