using System.Text.Json;
using STI.Kpi.Api.Features.Scoring;
using Xunit;

public class ScoringTests
{
    private record Case(string Name, string Dir, decimal? Actual, decimal? Target, decimal? Low, decimal? High, decimal? Ach, string? Rag, int? Score);
    private record Table(Rules Rules, Case[] Cases);
    private static readonly Table T = JsonSerializer.Deserialize<Table>(File.ReadAllText(Path.Combine(AppContext.BaseDirectory, "scoring-cases.json")), JsonSerializerOptions.Web)!;
    public static IEnumerable<object[]> Names => T.Cases.Select(c => new object[] { c.Name });

    [Theory, MemberData(nameof(Names))]
    public void Matches_the_shared_table(string name)
    {
        var c = T.Cases.Single(x => x.Name == name);
        var a = ScoringService.Achievement(c.Dir, c.Actual, c.Target, c.Low, c.High, T.Rules);
        Assert.Equal(c.Ach, a);
        Assert.Equal(c.Rag, ScoringService.Rag(a, T.Rules));
        Assert.Equal(c.Score, ScoringService.Score(a, T.Rules));
    }

    [Fact]
    public void Weighted_leaves_out_missing_scores_and_zero_weights()
    {
        Assert.Equal(3.4m, ScoringService.Weighted([(40, 4), (60, 3), (0, 1), (50, null)]));
        Assert.Null(ScoringService.Weighted([(40, null)]));
    }
}
