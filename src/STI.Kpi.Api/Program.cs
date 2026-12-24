using System.Text;
using Dapper;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Mvc;
using Microsoft.IdentityModel.Tokens;
using MySqlConnector;
using Serilog;
using STI.Kpi.Api.Auth;
using STI.Kpi.Api.Common;
using STI.Kpi.Api.Database;
using STI.Kpi.Api.Features;

DefaultTypeMap.MatchNamesWithUnderscores = true;
string[] commands = ["migrate", "seed-demo", "reset-demo", "import-base", "create-local-admin"];
var command = args.FirstOrDefault(commands.Contains);
var builder = WebApplication.CreateBuilder(command == null ? args : args.Where(a => a.StartsWith("--")).ToArray());
builder.Configuration.AddJsonFile("appsettings.Local.json", optional: true).AddEnvironmentVariables();
var cfg = builder.Configuration;
var cs = cfg.GetConnectionString("Kpi");
if (string.IsNullOrWhiteSpace(cs)) throw new InvalidOperationException("ConnectionStrings:Kpi is not set. See README.md.");

if (command != null)
{
    if (command is "seed-demo" or "reset-demo" && !builder.Environment.IsDevelopment()) throw new InvalidOperationException("Development only.");
    if (command == "reset-demo") await DemoSeed.Reset(cs);
    if (command is "migrate" or "seed-demo" or "reset-demo") await Migrator.Run(cs, builder.Environment.IsDevelopment(), Console.WriteLine);
    if (command is "seed-demo" or "reset-demo") await DemoSeed.Run(cs, Console.WriteLine);
    if (command is "import-base" or "create-local-admin")
    {
        await using var c = new MySqlConnection(cs);
        await c.OpenAsync();
        if (command == "import-base") Console.WriteLine($"{await BaseKpiController.Import(c)} base KPIs");
        else
        {
            var user = args.SkipWhile(a => a != command).Skip(1).FirstOrDefault() ?? throw new InvalidOperationException("create-local-admin <username>");
            Console.Write("Password (12 characters or more): ");
            var pw = Console.ReadLine() ?? "";
            if (pw.Length < 12) throw new InvalidOperationException("The password must have 12 characters or more.");
            await c.ExecuteAsync("INSERT INTO local_user (username, password_hash, created_by) VALUES (@user, @hash, 'cli') ON DUPLICATE KEY UPDATE password_hash = @hash, is_active = 1, updated_by = 'cli'", new { user, hash = PasswordHasher.Hash(pw) });
            Console.WriteLine("saved");
        }
    }
    return;
}

if (Encoding.UTF8.GetByteCount(cfg["Auth:Jwt:Key"] ?? "") < 32) throw new InvalidOperationException("Auth:Jwt:Key must be 32 bytes or more. See README.md.");
var mode = cfg["Auth:Mode"];
if (mode is not ("local" or "dev")) throw new InvalidOperationException($"Auth:Mode '{mode}' is not available yet (sso is waiting for the STI Main registration).");
if (mode == "dev" && !builder.Environment.IsDevelopment()) throw new InvalidOperationException("Auth:Mode 'dev' has no passwords and only runs in Development.");

builder.Host.UseSerilog((_, l) => l.MinimumLevel.Information()
    .MinimumLevel.Override("Microsoft.AspNetCore", Serilog.Events.LogEventLevel.Warning)
    .WriteTo.Console().WriteTo.File(Path.Combine(cfg["App:LogPath"]!, "kpi-.log"), rollingInterval: RollingInterval.Day, retainedFileCountLimit: 30));
builder.Services.AddHttpContextAccessor();
builder.Services.AddSingleton<AppClock>().AddSingleton<Db>().AddSingleton<SessionService>().AddScoped<CallerAccessor>();
builder.Services.AddControllers().ConfigureApiBehaviorOptions(o => o.InvalidModelStateResponseFactory = x =>
    new BadRequestObjectResult(new ApiResponse(false, Lang.IsEn(x.HttpContext) ? "The data sent is not valid." : "ข้อมูลที่ส่งมาไม่ถูกต้อง",
        x.ModelState.Where(e => e.Value!.Errors.Count > 0).ToDictionary(e => e.Key, e => e.Value!.Errors[0].ErrorMessage))));
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(o =>
{
    o.MapInboundClaims = false;
    o.TokenValidationParameters = new TokenValidationParameters
    {
        ValidIssuer = SessionService.Issuer, ValidAudience = SessionService.Issuer, IssuerSigningKey = SessionService.Key(cfg),
        ValidAlgorithms = [SecurityAlgorithms.HmacSha256], ClockSkew = TimeSpan.FromSeconds(30), NameClaimType = "username", RoleClaimType = "role"
    };
    o.Events = new JwtBearerEvents
    {
        OnTokenValidated = async x =>
        {
            var jti = x.Principal!.FindFirst("jti")?.Value;
            if (jti == null || !await x.HttpContext.RequestServices.GetRequiredService<SessionService>().IsLive(jti)) x.Fail("session ended");
        },
        OnChallenge = async x =>
        {
            x.HandleResponse();
            await ExceptionMiddleware.Write(x.HttpContext, 401, Lang.IsEn(x.HttpContext) ? "Please sign in." : "กรุณาเข้าสู่ระบบ", null);
        }
    };
});
builder.Services.AddAuthorization();

var app = builder.Build();
app.UsePathBase(cfg["App:PathBase"]);
app.UseMiddleware<ExceptionMiddleware>();
app.UseDefaultFiles();
app.UseStaticFiles();
app.UseRouting();
app.UseAuthentication();
app.UseAuthorization();
app.MapControllers();
app.Map("/api/{**rest}", (HttpContext x) => ExceptionMiddleware.Write(x, 404, Lang.IsEn(x) ? "Not found." : "ไม่พบข้อมูล", null));
app.MapFallbackToFile("index.html");
app.Run();
