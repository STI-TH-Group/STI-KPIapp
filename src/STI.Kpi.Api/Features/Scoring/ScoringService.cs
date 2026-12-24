namespace STI.Kpi.Api.Features.Scoring;

public record Band(decimal MinAchievement, int Score);

public record Rules(decimal Green, decimal Amber, decimal Cap, IReadOnlyList<Band> Bands)
{
    public static readonly Rules Default = new(100, 90, 120, [new(110, 5), new(100, 4), new(90, 3), new(80, 2)]);
}

/// <summary>
/// The scoring rules (TDD section 3). Achievement is a PERCENT (100 = on target).
/// Mirrored in STI.Kpi.Web/src/features/scoring.ts; both are tested against tests/scoring-cases.json.
/// </summary>
public static class ScoringService
{
    public static decimal? Achievement(string direction, decimal? actual, decimal? target, decimal? low, decimal? high, Rules r)
    {
        if (actual is not { } v) return null;
        decimal ratio;
        switch (direction)
        {
            case "up":
                if (target is not { } tu) return null;
                ratio = tu == 0 ? (v > 0 ? 9m : 1m) : v / tu;
                break;
            case "down":
                if (target is not { } td) return null;
                ratio = v <= 0 ? 9m : td / v;
                break;
            case "range":
                if (low is not { } lo || high is not { } hi) return null;
                // Outside the range: PROVISIONAL distance rule, still to agree with HR (TDD open item).
                ratio = v >= lo && v <= hi ? 1m : v < lo ? (lo == 0 ? 0 : v / lo) : hi / v;
                break;
            case "pass":
                ratio = v >= 1 ? 1m : 0m;
                break;
            default: return null;
        }
        return Math.Round(Math.Clamp(ratio * 100m, 0m, r.Cap), 4, MidpointRounding.AwayFromZero);
    }

    public static string? Rag(decimal? ach, Rules r) => ach is not { } a ? null : a >= r.Green ? "green" : a >= r.Amber ? "amber" : "red";

    public static int? Score(decimal? ach, Rules r)
    {
        if (ach is not { } a) return null;
        foreach (var b in r.Bands.OrderByDescending(b => b.MinAchievement)) if (a >= b.MinAchievement) return b.Score;
        return 1;
    }

    /// <summary>Weighted average of the scores; items with no score or no weight are left out.</summary>
    public static decimal? Weighted(IEnumerable<(decimal Weight, decimal? Score)> items)
    {
        decimal w = 0, s = 0;
        foreach (var (weight, score) in items) if (score is { } x && weight > 0) { w += weight; s += weight * x; }
        return w == 0 ? null : s / w;
    }
}
