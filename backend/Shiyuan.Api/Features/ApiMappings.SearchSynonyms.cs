using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Data;
using Shiyuan.Api.Infrastructure;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static string? ResolveSearchSynonym(string keyword) => keyword.Trim().ToLowerInvariant() switch
    {
        "源码" or "source" => "源代码",
        "源代码" => "源码",
        "教程" or "guide" => "指南",
        "指南" => "教程",
        "端游" => "网游",
        "网游" => "端游",
        "支付" or "pay" => "结算",
        "结算" => "支付",
        "会员" or "vip" => "VIP",
        _ => null
    };

    /// <summary>
    /// 零结果时给出一个轻量拼写建议。只读取资源标题和标签，候选量有限，不引入额外搜索服务。
    /// </summary>
    private static async Task<string?> BuildSearchSuggestionAsync(AppDbContext db, string keyword)
    {
        var normalized = keyword.Trim().ToLowerInvariant();
        if (normalized.Length < 2) return null;
        if (normalized.Length > InputLimits.SearchKeyword) normalized = normalized[..InputLimits.SearchKeyword];

        var resources = await db.Resources
            .AsNoTracking()
            .Where(x => x.IsActive && x.PublishedAt <= DateTime.UtcNow)
            .Select(x => new { x.Title, x.Tags })
            .Take(1000)
            .ToListAsync();

        var candidates = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var resource in resources)
        {
            foreach (var tag in resource.Tags.Split([',', '，', '/', '|', '、'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            {
                if (tag.Length is >= 2 and <= 20) candidates.Add(tag);
            }

            foreach (var token in Regex.Split(resource.Title, @"[\s,，、/|·\-—_()（）【】\[\]]+"))
            {
                if (token.Length is >= 2 and <= 20) candidates.Add(token.Trim());
            }
        }

        var maxDistance = normalized.Length <= 4 ? 1 : 2;
        string? best = null;
        var bestDistance = int.MaxValue;
        foreach (var candidate in candidates)
        {
            var normalizedCandidate = candidate.ToLowerInvariant();
            if (normalizedCandidate == normalized) continue;
            if (Math.Abs(normalized.Length - normalizedCandidate.Length) > maxDistance) continue;

            var distance = LevenshteinDistance(normalized, normalizedCandidate);
            if (distance > maxDistance || distance >= bestDistance) continue;

            best = candidate;
            bestDistance = distance;
        }

        return best;
    }

    private static int LevenshteinDistance(string left, string right)
    {
        if (left.Length == 0) return right.Length;
        if (right.Length == 0) return left.Length;

        var previous = new int[right.Length + 1];
        var current = new int[right.Length + 1];
        for (var j = 0; j <= right.Length; j++) previous[j] = j;

        for (var i = 1; i <= left.Length; i++)
        {
            current[0] = i;
            for (var j = 1; j <= right.Length; j++)
            {
                var cost = left[i - 1] == right[j - 1] ? 0 : 1;
                current[j] = Math.Min(Math.Min(current[j - 1] + 1, previous[j] + 1), previous[j - 1] + cost);
            }

            (previous, current) = (current, previous);
        }

        return previous[right.Length];
    }
}
