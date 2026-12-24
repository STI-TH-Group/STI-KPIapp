using Dapper;
using MySqlConnector;

namespace STI.Kpi.Api.Database;

/// <summary>Applies Database/Migrations/00N_*.sql that schema_migration does not list yet. Never drops anything.</summary>
public static class Migrator
{
    public static async Task Run(string connectionString, bool createSchema, Action<string> log)
    {
        var b = new MySqlConnectionStringBuilder(connectionString) { AllowUserVariables = true };
        if (createSchema)
        {
            var schema = b.Database;
            if (!System.Text.RegularExpressions.Regex.IsMatch(schema, "^[a-z0-9_]+$")) throw new InvalidOperationException("Bad schema name.");
            await using var root = new MySqlConnection(new MySqlConnectionStringBuilder(b.ConnectionString) { Database = "" }.ConnectionString);
            await root.OpenAsync();
            await root.ExecuteAsync($"CREATE DATABASE IF NOT EXISTS `{schema}` DEFAULT CHARACTER SET utf8mb4 DEFAULT COLLATE utf8mb4_unicode_ci");
        }
        await using var c = new MySqlConnection(b.ConnectionString);
        await c.OpenAsync();
        var has = await c.ExecuteScalarAsync<int>("SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'schema_migration'");
        var done = has == 0 ? [] : (await c.QueryAsync<string>("SELECT version FROM schema_migration")).ToHashSet();
        foreach (var f in Directory.GetFiles(Path.Combine(AppContext.BaseDirectory, "Database", "Migrations"), "*.sql").Order(StringComparer.Ordinal))
        {
            var v = Path.GetFileName(f)[..3];
            if (done.Contains(v)) continue;
            log($"applying {Path.GetFileName(f)}");
            await c.ExecuteAsync(await File.ReadAllTextAsync(f), commandTimeout: 120);
        }
        log("database is up to date");
    }
}
