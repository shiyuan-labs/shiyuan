using System.Text.RegularExpressions;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Platform.Recommendations;

public sealed record ResourceRating(double Average, int Count);

/// <summary>
/// Explainable hybrid recommender for the "related resources" module.
/// It combines content similarity (category/tags/title/summary), commercial
/// quality (sales/views/rating), freshness and a small set of business rules.
/// The catalog is small enough to rank in memory; when it grows, candidates
/// should be pre-filtered by category/tag in the database or a search index.
/// </summary>
public static class ResourceRecommender
{
    private static readonly Regex TokenPattern = new(@"[a-z0-9]+|[\u4e00-\u9fff]+", RegexOptions.Compiled);

    public static IReadOnlyList<ResourceItem> Rank(
        ResourceItem source,
        IReadOnlyCollection<ResourceItem> candidates,
        IReadOnlyDictionary<int, ResourceRating> ratings,
        IReadOnlySet<int> purchasedIds,
        int take = 3)
    {
        if (take <= 0 || candidates.Count == 0) return Array.Empty<ResourceItem>();

        var sourceTags = BuildTags(source.Tags);
        var sourceTitle = BuildTextTokens(source.Title);
        var sourceSummary = BuildTextTokens(source.Summary);
        var maxSales = Math.Log(1 + candidates.Max(x => Math.Max(0, x.Sales)));
        var maxViews = Math.Log(1 + candidates.Max(x => Math.Max(0, x.Views)));
        var now = DateTime.UtcNow;

        var scored = candidates
            .Where(x => x.IsActive && x.Id != source.Id)
            .Select(candidate =>
            {
                var tags = BuildTags(candidate.Tags);
                var title = BuildTextTokens(candidate.Title);
                var summary = BuildTextTokens(candidate.Summary);
                var sameCategory = candidate.CategoryId == source.CategoryId ? 1d : 0d;
                var tagSimilarity = Dice(sourceTags, tags);
                var titleSimilarity = Dice(sourceTitle, title);
                var summarySimilarity = Dice(sourceSummary, summary);
                var priceFit = PriceFit(source.Price, candidate.Price);
                var salesScore = maxSales > 0 ? Math.Log(1 + Math.Max(0, candidate.Sales)) / maxSales : 0d;
                var viewsScore = maxViews > 0 ? Math.Log(1 + Math.Max(0, candidate.Views)) / maxViews : 0d;
                var popularity = 0.6d * salesScore + 0.4d * viewsScore;
                var quality = RatingQuality(ratings.GetValueOrDefault(candidate.Id));
                var freshness = Freshness(candidate.UpdatedAt ?? candidate.CreatedAt, now);
                var inStock = Math.Max(0, candidate.InventoryCapacity - candidate.Sales) > 0 ? 1d : 0d;
                var featured = candidate.IsFeatured ? 1d : 0d;
                var purchasedPenalty = purchasedIds.Contains(candidate.Id) ? -18d : 0d;

                var score =
                    24d * sameCategory +
                    30d * tagSimilarity +
                    12d * titleSimilarity +
                    6d * summarySimilarity +
                    6d * priceFit +
                    14d * popularity +
                    8d * quality +
                    5d * freshness +
                    3d * featured +
                    3d * inStock +
                    purchasedPenalty;

                return new ScoredResource(candidate, score);
            })
            .OrderByDescending(x => x.Score)
            .ThenByDescending(x => x.Resource.Sales)
            .ThenByDescending(x => x.Resource.Views)
            .ThenBy(x => x.Resource.Id)
            .Take(take)
            .Select(x => x.Resource)
            .ToList();

        return scored;
    }

    private static double PriceFit(decimal sourcePrice, decimal candidatePrice)
    {
        var left = Math.Max(0m, sourcePrice);
        var right = Math.Max(0m, candidatePrice);
        var denominator = Math.Max(1m, Math.Max(left, right));
        return 1d - (double)(Math.Abs(left - right) / denominator);
    }

    private static double RatingQuality(ResourceRating? rating)
    {
        if (rating is null || rating.Count <= 0) return 0.55d;
        // Bayesian smoothing keeps a single 5-star rating from outranking a
        // consistently well-rated resource with more reviews.
        const double priorAverage = 4.2d;
        const double priorWeight = 5d;
        var smoothed = (rating.Average * rating.Count + priorAverage * priorWeight) / (rating.Count + priorWeight);
        return Math.Clamp(smoothed / 5d, 0d, 1d);
    }

    private static double Freshness(DateTime timestamp, DateTime now)
    {
        var days = Math.Max(0d, (now - timestamp).TotalDays);
        return Math.Exp(-days / 180d);
    }

    private static HashSet<string> BuildTags(string? tags)
        => (tags ?? string.Empty)
            .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(Normalize)
            .Where(x => x.Length > 0)
            .ToHashSet(StringComparer.Ordinal);

    private static HashSet<string> BuildTextTokens(string? text)
    {
        var tokens = new HashSet<string>(StringComparer.Ordinal);
        foreach (Match match in TokenPattern.Matches(Normalize(text)))
        {
            var value = match.Value;
            if (value.Length == 0) continue;
            if (value[0] is >= '\u4e00' and <= '\u9fff')
            {
                // Chinese text has no spaces: bigrams provide useful overlap
                // without treating every single character as a match.
                if (value.Length == 1) tokens.Add(value);
                for (var i = 0; i < value.Length - 1; i++) tokens.Add(value.Substring(i, 2));
            }
            else if (value.Length >= 2)
            {
                tokens.Add(value);
            }
        }
        return tokens;
    }

    private static string Normalize(string? value)
        => (value ?? string.Empty).Trim().ToLowerInvariant().Replace(" ", string.Empty);

    private static double Dice(HashSet<string> left, HashSet<string> right)
    {
        if (left.Count == 0 || right.Count == 0) return 0d;
        var intersection = left.Count(x => right.Contains(x));
        return 2d * intersection / (left.Count + right.Count);
    }

    private sealed record ScoredResource(ResourceItem Resource, double Score);
}
