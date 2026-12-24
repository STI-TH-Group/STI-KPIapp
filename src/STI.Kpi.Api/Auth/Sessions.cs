using System.Collections.Concurrent;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using Dapper;
using Microsoft.IdentityModel.Tokens;
using STI.Kpi.Api.Common;

namespace STI.Kpi.Api.Auth;

/// <summary>Mints KPI's own HS256 token and keeps one auth_session row per sign-in.</summary>
public class SessionService(Db db, IConfiguration cfg)
{
    public const string Issuer = "sti-kpi";
    private readonly ConcurrentDictionary<string, (bool Ok, DateTime At)> _seen = new();

    public static SymmetricSecurityKey Key(IConfiguration cfg) => new(Encoding.UTF8.GetBytes(cfg["Auth:Jwt:Key"]!));

    public async Task<(string Token, DateTime Expires)> Start(string username, string fullName, string authType, IEnumerable<string> roles, string? ip)
    {
        var jti = Guid.NewGuid().ToString("N");
        var hours = cfg.GetValue<double>(authType == "LOCAL" ? "Auth:Jwt:LocalAdminHours" : "Auth:Jwt:Hours");
        var now = DateTime.UtcNow;
        var exp = now.AddHours(hours);
        await using (var c = await db.Open())
            await c.ExecuteAsync("""
                INSERT INTO auth_session (session_id, username, auth_type, issued_at, expires_at, client_ip)
                VALUES (@jti, @username, @authType, @a, @b, @ip)
                """, new { jti, username, authType, a = now.ToLocalTime(), b = exp.ToLocalTime(), ip });
        var claims = new List<Claim> { new("jti", jti), new("username", username), new("full_name", fullName), new("auth_type", authType) };
        claims.AddRange(roles.Select(r => new Claim("role", r)));
        var token = new JwtSecurityToken(Issuer, Issuer, claims, now, exp, new SigningCredentials(Key(cfg), SecurityAlgorithms.HmacSha256));
        return (new JwtSecurityTokenHandler().WriteToken(token), exp);
    }

    /// <summary>False once the session is revoked. Cached for 60 seconds.</summary>
    public async Task<bool> IsLive(string jti)
    {
        if (_seen.TryGetValue(jti, out var s) && DateTime.UtcNow - s.At < TimeSpan.FromSeconds(60)) return s.Ok;
        await using var c = await db.Open();
        var ok = await c.ExecuteScalarAsync<int>("SELECT COUNT(*) FROM auth_session WHERE session_id = @jti AND revoked_at IS NULL", new { jti }) > 0;
        if (_seen.Count > 5000) _seen.Clear();
        _seen[jti] = (ok, DateTime.UtcNow);
        return ok;
    }

    public async Task Revoke(string jti)
    {
        await using var c = await db.Open();
        await c.ExecuteAsync("UPDATE auth_session SET revoked_at = NOW() WHERE session_id = @jti AND revoked_at IS NULL", new { jti });
        _seen[jti] = (false, DateTime.UtcNow);
    }
}

public record DevUser(string Username, string Th, string En, string[] Roles);

/// <summary>Development only (Auth:Mode = dev): the prototype's six "view as" roles, with no password.</summary>
public static class DevUsers
{
    public static readonly DevUser[] All =
    [
        new("dev.exec", "ผู้บริหาร (MD)", "Executive (MD)", ["executive"]),
        new("dev.council", "สภากลยุทธ์", "Strategy Council", ["council"]),
        new("dev.owner", "เจ้าของ KPI · หัวหน้าทีมฉีด", "KPI owner · Injection lead", []),
        new("dev.entry", "ผู้บันทึกข้อมูล · ทีมฉีด", "Data entry · Injection", []),
        new("dev.hr", "HR / ผู้ดูแลระบบ", "HR / KPI admin", ["admin"]),
        new("dev.staff", "พนักงานทั่วไป", "All staff", []),
    ];
}

/// <summary>Who is calling and what they are assigned to. Loaded once per request.</summary>
public class Caller
{
    public string Username { get; init; } = "";
    public string FullName { get; init; } = "";
    public string AuthType { get; init; } = "";
    public string Jti { get; init; } = "";
    public HashSet<string> Roles { get; init; } = [];
    public HashSet<long> Owns { get; init; } = [];
    public HashSet<long> Reviews { get; init; } = [];
    public HashSet<long> Member { get; init; } = [];
    /// <summary>KPIs this user enters, with the unit each belongs to.</summary>
    public Dictionary<long, long> EntryKpis { get; init; } = [];

    public bool IsLocal => AuthType == "LOCAL";
    public bool IsExec => !IsLocal && Roles.Contains("executive");
    public bool IsCouncil => !IsLocal && Roles.Contains("council");
    /// <summary>Admin module. The local admin gets this and nothing else.</summary>
    public bool IsAdmin => Roles.Contains("admin") || IsLocal;
    public bool SeesAll => IsExec || IsCouncil || (!IsLocal && Roles.Contains("admin"));

    public bool CanEnterKpi(long kpiId, long unitId) => !IsLocal && (Owns.Contains(unitId) || EntryKpis.ContainsKey(kpiId));
    public bool CanEnterUnit(long unitId) => !IsLocal && (Owns.Contains(unitId) || EntryKpis.ContainsValue(unitId));
    public bool OwnsUnit(long unitId) => !IsLocal && Owns.Contains(unitId);
}

public class CallerAccessor(IHttpContextAccessor http, Db db)
{
    private Caller? _me;

    public async Task<Caller> Get()
    {
        if (_me != null) return _me;
        var p = http.HttpContext!.User;
        var u = p.FindFirstValue("username") ?? throw new ApiException(401, "กรุณาเข้าสู่ระบบ", "Please sign in.");
        await using var c = await db.Open();
        var units = (await c.QueryAsync<(long Unit, string Role)>("SELECT org_unit_id, role FROM org_unit_role WHERE username = @u AND is_active = 1", new { u })).ToList();
        var kpis = await c.QueryAsync<(long Kpi, long Unit)>("""
            SELECT a.kpi_id, k.org_unit_id FROM kpi_assignment a JOIN kpi k ON k.id = a.kpi_id
            WHERE a.username = @u AND a.is_active = 1 AND k.is_active = 1
            """, new { u });
        HashSet<long> Of(string r) => units.Where(x => x.Role == r).Select(x => x.Unit).ToHashSet();
        return _me = new Caller
        {
            Username = u,
            FullName = p.FindFirstValue("full_name") ?? u,
            AuthType = p.FindFirstValue("auth_type") ?? "",
            Jti = p.FindFirstValue("jti") ?? "",
            Roles = p.FindAll("role").Select(x => x.Value).ToHashSet(),
            Owns = Of("owner"), Reviews = Of("reviewer"), Member = Of("member"),
            EntryKpis = kpis.ToDictionary(x => x.Kpi, x => x.Unit)
        };
    }
}
