using System.Text.Json;
using Dapper;
using Microsoft.AspNetCore.Mvc;
using MySqlConnector;
using STI.Kpi.Api.Auth;
using STI.Kpi.Api.Common;

namespace STI.Kpi.Api.Features;

public record DecisionBody(string? Decision);

/// <summary>The 2026 department KPI inventory next to the strategy v3 goal KPIs.</summary>
[Route("api/base-kpis")]
public class BaseKpiController(Db db, CallerAccessor caller, AppClock clock) : KpiControllerBase(db, caller, clock)
{
    private static readonly string[] Decisions = ["keep", "fix", "link", "merge", "retire", "add"];
    private static string Seed(string f) => Path.Combine(AppContext.BaseDirectory, "Database", "Seed", f);
    private static readonly Lazy<JsonElement> Goals = new(() => JsonDocument.Parse(System.IO.File.ReadAllText(Seed("goals-v3.json"))).RootElement.Clone());
    private static readonly Lazy<JsonElement> Depts = new(() => JsonDocument.Parse(System.IO.File.ReadAllText(Seed("base-kpi-2026.json"))).RootElement.GetProperty("depts").Clone());

    public class Row { public string Code { get; set; } = ""; public string? Decision { get; set; } public string? DetailJson { get; set; } }

    [HttpGet]
    public async Task<IActionResult> List()
    {
        if ((await Me()).IsLocal) throw ApiException.Forbidden();
        await using var c = await Db.Open();
        var rows = await c.QueryAsync<Row>("SELECT code, decision, detail_json FROM base_kpi WHERE is_active = 1 ORDER BY id");
        return Done(new
        {
            goals = Goals.Value.GetProperty("goals"), gaps = Goals.Value.GetProperty("gaps"), depts = Depts.Value,
            kpis = rows.Select(r => new { r.Code, r.Decision, detail = r.DetailJson == null ? (JsonElement?)null : JsonDocument.Parse(r.DetailJson).RootElement })
        });
    }

    [HttpPut("{code}/decision")]
    public async Task<IActionResult> Decide(string code, DecisionBody b)
    {
        var me = await Me();
        if (!me.IsExec && !me.IsCouncil) throw ApiException.Forbidden();
        if (!Decisions.Contains(b.Decision)) throw ApiException.Bad("เลือกข้อเสนอไม่ถูกต้อง", "Unknown decision.");
        await Db.Tx(async (c, tx) =>
        {
            var old = await c.QueryFirstOrDefaultAsync<Row>("SELECT code, decision FROM base_kpi WHERE code = @code AND is_active = 1 FOR UPDATE", new { code }, tx) ?? throw ApiException.NotFound();
            await c.ExecuteAsync("UPDATE base_kpi SET decision = @d, updated_by = @u WHERE code = @code", new { code, d = b.Decision, u = me.Username }, tx);
            await Log(c, tx, me, "update", "base_kpi", code, $"เปลี่ยนข้อเสนอ KPI พื้นฐาน {code}: {old.Decision} → {b.Decision}", new { old.Decision }, new { b.Decision });
        });
        return Done(null, T("บันทึกข้อเสนอแล้ว", "Decision saved."));
    }

    /// <summary>Loads or refreshes the inventory. A decision somebody has already changed is kept.</summary>
    public static async Task<int> Import(MySqlConnection c)
    {
        var n = 0;
        foreach (var k in JsonDocument.Parse(await System.IO.File.ReadAllTextAsync(Seed("base-kpi-2026.json"))).RootElement.GetProperty("kpis").EnumerateArray())
        {
            await c.ExecuteAsync("""
                INSERT INTO base_kpi (code, dept, name_th, rule, months_json, decision, detail_json, created_by) VALUES (@code, @dept, @th, @rule, @months, @dec, @detail, 'import')
                ON DUPLICATE KEY UPDATE dept = @dept, name_th = @th, rule = @rule, months_json = @months, detail_json = @detail, updated_by = 'import'
                """, new
            {
                code = k.GetProperty("c").GetString(), dept = k.GetProperty("d").GetString(), th = k.GetProperty("th").GetString(), rule = k.GetProperty("rule").GetRawText(),
                months = k.GetProperty("m").GetRawText(), dec = k.GetProperty("dec0").GetString(), detail = k.GetRawText()
            });
            n++;
        }
        return n;
    }
}
