using System.Text.Json;
using Dapper;
using MySqlConnector;
using STI.Kpi.Api.Features;
using STI.Kpi.Api.Features.Scoring;

namespace STI.Kpi.Api.Database;

/// <summary>The prototype's sample year. Examples only, so it refuses any schema not named *_dev or *_test.</summary>
public static class DemoSeed
{
    public static void Guard(string connectionString)
    {
        var name = new MySqlConnectionStringBuilder(connectionString).Database;
        if (!name.EndsWith("_dev") && !name.EndsWith("_test")) throw new InvalidOperationException($"Sample data is refused: schema '{name}' is not named *_dev or *_test.");
    }

    public static async Task Reset(string connectionString)
    {
        Guard(connectionString);
        var b = new MySqlConnectionStringBuilder(connectionString);
        var name = b.Database;
        b.Database = "";
        await using var c = new MySqlConnection(b.ConnectionString);
        await c.OpenAsync();
        await c.ExecuteAsync($"DROP DATABASE IF EXISTS `{name}`");
    }

    public static async Task Run(string connectionString, Action<string> log)
    {
        Guard(connectionString);
        await using var c = new MySqlConnection(connectionString);
        await c.OpenAsync();
        if (await c.ExecuteScalarAsync<int>("SELECT COUNT(*) FROM org_unit") > 0) { log("sample data is already there"); return; }
        var demo = JsonDocument.Parse(await File.ReadAllTextAsync(Path.Combine(AppContext.BaseDirectory, "Database", "Seed", "demo.json"))).RootElement;
        await using var tx = await c.BeginTransactionAsync();
        static string S(JsonElement e, string p) => e.GetProperty(p).GetString()!;
        static decimal? D(JsonElement e, string p) => e.TryGetProperty(p, out var v) && v.ValueKind == JsonValueKind.Number ? v.GetDecimal() : null;
        const string by = "demo";

        var cycle = await c.ExecuteScalarAsync<long>("SELECT id FROM cycle WHERE year = 2027", null, tx);
        await c.ExecuteAsync("UPDATE cycle SET status = 'open' WHERE id = @cycle", new { cycle }, tx);
        var units = new Dictionary<string, long>();
        foreach (var u in demo.GetProperty("units").EnumerateArray())
        {
            var parent = u.TryGetProperty("parent", out var p) ? p.GetString() : null;
            units[S(u, "id")] = await c.ExecuteScalarAsync<long>("INSERT INTO org_unit (code, name, name_th, parent_id, level, created_by) VALUES (@code, @en, @th, @pid, @level, @by); SELECT LAST_INSERT_ID();",
                new { code = S(u, "id"), en = S(u, "en"), th = S(u, "th"), pid = parent == null ? (long?)null : units[parent], level = parent == null ? "company" : parent == "CO" ? "division" : "team", by }, tx);
        }
        var strats = new Dictionary<string, long>();
        foreach (var s in demo.GetProperty("strats").EnumerateArray())
            strats[S(s, "id")] = await c.ExecuteScalarAsync<long>("INSERT INTO strategy (cycle_id, code, name, name_th, created_by) VALUES (@cycle, @code, @en, @th, @by); SELECT LAST_INSERT_ID();", new { cycle, code = S(s, "id"), en = S(s, "en"), th = S(s, "th"), by }, tx);
        await AdminController.CreatePeriods(c, tx, cycle, 2027, by);
        await c.ExecuteAsync("UPDATE period SET status = CASE WHEN seq <= 3 THEN 'locked' WHEN seq = 4 THEN 'closed' ELSE 'open' END WHERE cycle_id = @cycle AND kind = 'month' AND seq <= 5", new { cycle }, tx);

        var ids = new Dictionary<string, long>();
        var kpis = demo.GetProperty("kpis").EnumerateArray().ToList();
        foreach (var k in kpis)
        {
            string unit = S(k, "unit"), parent = S(k, "parent"), status = S(k, "status");
            var owner = unit == "INJ" ? "dev.owner" : $"demo.owner.{unit.ToLowerInvariant()}";
            var id = ids[S(k, "id")] = await c.ExecuteScalarAsync<long>("""
                INSERT INTO kpi (cycle_id, code, name, name_th, org_unit_id, unit, direction, aggregation, source, status, layer, parent_kpi_id, strategy_id, created_by, created_at)
                VALUES (@cycle, @code, @en, @th, @unit, @u, @dir, @agg, @src, @status, 'goal', @pk, @sid, @owner, @at); SELECT LAST_INSERT_ID();
                """, new { cycle, code = S(k, "id"), en = S(k, "en"), th = S(k, "th"), unit = units[unit], u = S(k, "u"), dir = S(k, "dir"), agg = S(k, "agg"), src = S(k, "src"), status, owner,
                pk = ids.TryGetValue(parent, out var pk) ? pk : (long?)null, sid = strats.TryGetValue(parent, out var sid) ? sid : (long?)null, at = status == "approved" ? new DateTime(2027, 1, 8, 9, 0, 0) : new DateTime(2027, 6, 4, 9, 0, 0) }, tx);
            var ok = status == "approved";
            await c.ExecuteAsync("INSERT INTO kpi_target (kpi_id, version, baseline, target, weight, milestones_json, approved_by, approved_at, created_by) VALUES (@id, 1, @b, @t, @w, @ms, @ab, @at, @owner)",
                new { id, b = D(k, "base"), t = D(k, "tgt"), w = D(k, "w") ?? 0, ms = k.TryGetProperty("ms", out var ms) ? ms.GetRawText() : null, ab = ok ? "dev.council" : null, at = ok ? new DateTime(2027, 1, 15, 9, 0, 0) : (DateTime?)null, owner }, tx);
            await Hist(id, new DateTime(ok ? 2027 : 2027, ok ? 1 : 6, ok ? 8 : 4, 9, 0, 0), owner, "submit", $"เสนอ KPI {S(k, "id")}");
            if (ok) await Hist(id, new DateTime(2027, 1, 15, 9, 0, 0), "dev.council", "approve", $"อนุมัติ KPI {S(k, "id")}");
        }
        Task Hist(long id, DateTime at, string who, string action, string note) => Common.Audit.Log(c, tx, at, who, "DEV", action, "kpi", id, note);

        var d = await CycleData.Load(c, 2027, tx);
        foreach (var k in kpis)
        {
            var row = d.KpiOf(S(k, "id"));
            var m = 0;
            foreach (var v in k.GetProperty("a").EnumerateArray())
            {
                m++;
                if (v.ValueKind != JsonValueKind.Number) continue;
                var t = d.TargetIn(row, m);
                var rag = ScoringService.Rag(ScoringService.Achievement(row.Direction, v.GetDecimal(), t?.For(m), null, null, d.Rules), d.Rules);
                await EntryController.Save(c, tx, d, row, d.Month(m)!, v.GetDecimal(), null, rag is "amber" or "red" && (m < 5 || row.Source != "erp") ? "(ตัวอย่าง) กำลังแก้ไขตามแผนของทีม" : null, row.Source, row.Source == "erp" ? "erp" : row.CreatedBy, new DateTime(2027, m, 1).AddMonths(1).AddDays(2));
            }
        }
        foreach (var t in demo.GetProperty("sub").EnumerateObject())
        {
            var m = 0;
            foreach (var v in t.Value.EnumerateArray())
                if (++m > 0 && v.GetInt32() == 1)
                    await c.ExecuteAsync("INSERT INTO entry_submission (org_unit_id, period_id, submitted_by, submitted_at, created_by) VALUES (@u, @p, @by, @at, @by)", new { u = units[t.Name], p = d.Month(m)!.Id, by, at = new DateTime(2027, m, 1).AddMonths(1).AddDays(3) }, tx);
        }
        var q1 = d.Periods.First(p => p.Kind == "quarter" && p.Seq == 1).Id;
        foreach (var r in demo.GetProperty("rev").EnumerateObject())
        {
            var stage = r.Value.GetProperty("stage").GetInt32();
            var owner = r.Name == "INJ" ? "dev.owner" : $"demo.owner.{r.Name.ToLowerInvariant()}";
            var rid = await c.ExecuteScalarAsync<long>("""
                INSERT INTO review (org_unit_id, period_id, stage, highlights, issues, owner_signed_by, owner_signed_at, reviewer_signed_by, reviewer_signed_at, created_by)
                VALUES (@u, @q1, @stage, @hi, @iss, @o, @oa, @r, @ra, @by); SELECT LAST_INSERT_ID();
                """, new { u = units[r.Name], q1, stage = new[] { "draft", "sent", "signed" }[stage], hi = S(r.Value, "hi"), iss = S(r.Value, "issues"), o = stage > 0 ? owner : null, oa = stage > 0 ? new DateTime(2027, 4, 9) : (DateTime?)null, r = stage > 1 ? "dev.council" : null, ra = stage > 1 ? new DateTime(2027, 4, 16) : (DateTime?)null, by }, tx);
            foreach (var kind in new[] { ("self", "self"), ("rev", "reviewer") })
                foreach (var s in r.Value.GetProperty(kind.Item1).EnumerateObject())
                    if (s.Value.ValueKind == JsonValueKind.Number)
                        await c.ExecuteAsync("INSERT INTO assessment (kpi_id, period_id, kind, score, created_by) VALUES (@k, @q1, @kind, @s, @by)", new { k = ids[s.Name], q1, kind = kind.Item2, s = s.Value.GetInt32(), by }, tx);
            foreach (var a in r.Value.GetProperty("actions").EnumerateArray())
                await c.ExecuteAsync("INSERT INTO review_action (review_id, action, owner_name, due_on, status, created_by) VALUES (@rid, @a, @o, @due, @s, @by)", new { rid, a = S(a, "a"), o = S(a, "o"), due = ThaiDate(S(a, "d")), s = S(a, "s") == "done" ? "done" : "open", by }, tx);
            foreach (var x in r.Value.GetProperty("changes").EnumerateArray())
                await c.ExecuteAsync("INSERT INTO change_request (kpi_id, from_target, to_target, reason, created_by) VALUES (@k, @f, @t, @w, @owner)", new { k = ids[S(x, "k")], f = D(x, "from"), t = D(x, "to"), w = S(x, "why"), owner }, tx);
        }
        await c.ExecuteAsync("INSERT INTO org_unit_role (org_unit_id, username, role, created_by) VALUES (@u, 'dev.owner', 'owner', @by)", new { u = units["INJ"], by }, tx);
        await c.ExecuteAsync("INSERT INTO kpi_assignment (kpi_id, username, created_by) SELECT id, 'dev.entry', @by FROM kpi WHERE org_unit_id = @u AND status = 'approved'", new { u = units["INJ"], by }, tx);
        await tx.CommitAsync();
        log($"sample data loaded: {units.Count} units, {ids.Count} KPIs, {await BaseKpiController.Import(c)} base KPIs");
    }

    private static DateTime? ThaiDate(string s)
    {
        string[] m = ["ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.", "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."];
        var p = s.Split(' ');
        return p.Length == 3 && Array.IndexOf(m, p[1]) is >= 0 and var i ? new DateTime(int.Parse(p[2]), i + 1, int.Parse(p[0])) : null;
    }
}
