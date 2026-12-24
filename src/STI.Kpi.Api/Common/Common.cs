using System.Text.Json;
using Dapper;
using MySqlConnector;

namespace STI.Kpi.Api.Common;

public record Pagination(int Page, int PageSize, int Total);
public record ApiResponse(bool Success, string? Message, object? Data, Pagination? Pagination = null);

/// <summary>A refusal the user should read. The middleware turns it into the standard envelope.</summary>
public class ApiException(int status, string th, string en, object? data = null) : Exception(en)
{
    public int Status { get; } = status;
    public string Th { get; } = th;
    public string En { get; } = en;
    public object? Payload { get; } = data;

    public static ApiException Forbidden(string th = "คุณไม่มีสิทธิ์ทำรายการนี้", string en = "You are not allowed to do this.") => new(403, th, en);
    public static ApiException NotFound(string th = "ไม่พบข้อมูล", string en = "Not found.") => new(404, th, en);
    public static ApiException Bad(string th, string en, object? data = null) => new(400, th, en, data);
    public static ApiException Conflict(string th, string en) => new(409, th, en);
}

public static class Lang
{
    public static bool IsEn(HttpContext c) => c.Request.Headers.AcceptLanguage.ToString().StartsWith("en", StringComparison.OrdinalIgnoreCase);
}

public class ExceptionMiddleware(RequestDelegate next, ILogger<ExceptionMiddleware> log)
{
    public async Task Invoke(HttpContext c)
    {
        try { await next(c); }
        catch (ApiException e) { await Write(c, e.Status, Lang.IsEn(c) ? e.En : e.Th, e.Payload); }
        catch (OperationCanceledException) when (c.RequestAborted.IsCancellationRequested) { }
        catch (Exception e)
        {
            log.LogError(e, "Unhandled error on {Method} {Path}", c.Request.Method, c.Request.Path);
            await Write(c, 500, Lang.IsEn(c) ? "Something went wrong. Please try again or tell IT." : "ระบบขัดข้อง ลองใหม่อีกครั้งหรือแจ้งฝ่าย IT", null);
        }
    }

    public static async Task Write(HttpContext c, int status, string message, object? data)
    {
        if (c.Response.HasStarted) return;
        c.Response.Clear();
        c.Response.StatusCode = status;
        await c.Response.WriteAsJsonAsync(new ApiResponse(false, message, data));
    }
}

/// <summary>Today, or App:DemoDate in development so the sample year can be shown.</summary>
public class AppClock
{
    private readonly DateTime? _demo;
    public AppClock(IConfiguration cfg, IWebHostEnvironment env)
    {
        if (env.IsDevelopment() && DateTime.TryParse(cfg["App:DemoDate"], out var d)) _demo = d;
    }
    public bool IsDemo => _demo.HasValue;
    public DateTime Now => _demo is { } d ? d.Date + DateTime.Now.TimeOfDay : DateTime.Now;
    public DateTime Today => Now.Date;
}

public class Db(IConfiguration cfg)
{
    public async Task<MySqlConnection> Open()
    {
        var c = new MySqlConnection(cfg.GetConnectionString("Kpi"));
        await c.OpenAsync();
        return c;
    }

    /// <summary>
    /// Runs the work in one transaction; any exception rolls it back. READ COMMITTED, not MySQL's default: a read made
    /// after waiting for a row lock must see what the other user just saved, not the snapshot from before the wait.
    /// </summary>
    public async Task<T> Tx<T>(Func<MySqlConnection, MySqlTransaction, Task<T>> work)
    {
        await using var c = await Open();
        await using var tx = await c.BeginTransactionAsync(System.Data.IsolationLevel.ReadCommitted);
        var r = await work(c, tx);
        await tx.CommitAsync();
        return r;
    }

    public Task Tx(Func<MySqlConnection, MySqlTransaction, Task> work) =>
        Tx(async (c, t) => { await work(c, t); return 0; });
}

public static class Audit
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web)
    { Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    public static Task Log(MySqlConnection c, MySqlTransaction? tx, DateTime at, string? user, string? authType, string action,
        string? entity, object? id, string? note, object? before = null, object? after = null, string? ip = null) =>
        c.ExecuteAsync("""
            INSERT INTO audit_log (occurred_at, username, auth_type, action, entity_type, entity_id, before_json, after_json, client_ip, note)
            VALUES (@at, @user, @authType, @action, @entity, @id, @before, @after, @ip, @note)
            """, new
        {
            at, user, authType, action, entity, id = id?.ToString(), ip,
            before = before == null ? null : JsonSerializer.Serialize(before, Json),
            after = after == null ? null : JsonSerializer.Serialize(after, Json),
            note = note is { Length: > 500 } ? note[..500] : note
        }, tx);
}
