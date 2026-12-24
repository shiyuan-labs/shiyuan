using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using System.Text;
using Shiyuan.Api.Contracts;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Infrastructure;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static bool TryNormalizeLandingPath(string? rawPath, out string normalizedPath)
    {
        normalizedPath = "/";
        if (string.IsNullOrWhiteSpace(rawPath))
        {
            return false;
        }

        var candidate = rawPath.Trim();
        if (!candidate.StartsWith('/') || candidate.StartsWith("//") || candidate.Contains("#") || candidate.Contains("://", StringComparison.Ordinal))
        {
            return false;
        }

        var queryIndex = candidate.IndexOf('?');
        var pathOnly = queryIndex >= 0 ? candidate[..queryIndex] : candidate;
        var query = queryIndex >= 0 ? candidate[(queryIndex + 1)..] : string.Empty;
        if (!IsSupportedLandingPath(pathOnly))
        {
            return false;
        }

        if (string.IsNullOrWhiteSpace(query))
        {
            normalizedPath = pathOnly;
            return true;
        }

        var parsedQuery = System.Web.HttpUtility.ParseQueryString(query);
        var builder = new StringBuilder();
        foreach (var key in parsedQuery.AllKeys.Where(key => !string.IsNullOrWhiteSpace(key)).OrderBy(key => key, StringComparer.Ordinal))
        {
            var values = parsedQuery.GetValues(key!);
            if (values is null) continue;
            foreach (var value in values)
            {
                if (builder.Length > 0) builder.Append('&');
                builder.Append(Uri.EscapeDataString(key!));
                builder.Append('=');
                builder.Append(Uri.EscapeDataString(value ?? string.Empty));
            }
        }

        normalizedPath = builder.Length == 0 ? pathOnly : $"{pathOnly}?{builder}";
        return true;
    }

    private static bool IsSupportedLandingPath(string path)
    {
        if (path is "/" or "/resources" or "/search" or "/bundles" or "/vip" or "/articles" or "/topics" or "/qa" or "/favorites" or "/library" or "/dashboard" or "/recharge" or "/account/change-password" or "/account/deactivate" or "/account/unban" or "/legal/about" or "/legal/terms" or "/legal/privacy")
        {
            return true;
        }

        if (path.StartsWith("/resources/", StringComparison.Ordinal) || path.StartsWith("/articles/", StringComparison.Ordinal) || path.StartsWith("/topics/", StringComparison.Ordinal) || path.StartsWith("/bundles/", StringComparison.Ordinal) || path.StartsWith("/activities/", StringComparison.Ordinal))
        {
            return path.Split('/', StringSplitOptions.RemoveEmptyEntries).All(segment => segment.All(ch => char.IsLetterOrDigit(ch) || ch == '-'));
        }

        return false;
    }

    private static int[] ParseTopicResourceIds(string rawResourceIds)
        => rawResourceIds.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(value => int.TryParse(value, out var id) ? id : 0)
            .Where(id => id > 0)
            .Distinct()
            .ToArray();

    private static int[] ParseBundleResourceIds(string rawResourceIds)
        => rawResourceIds.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(value => int.TryParse(value, out var id) ? id : 0)
            .Where(id => id > 0)
            .Distinct()
            .ToArray();

    private static async Task<List<ResourceItem>> GetTopicResourcesAsync(AppDbContext db, TopicPage topic)
    {
        var resourceIds = ParseTopicResourceIds(topic.ResourceIds);
        if (resourceIds.Length == 0)
        {
            return new List<ResourceItem>();
        }

        var now = DateTime.UtcNow;
        var items = await db.Resources.Include(x => x.Category).Where(x => resourceIds.Contains(x.Id) && x.IsActive && x.PublishedAt <= now).ToListAsync();
        return items.OrderBy(x => Array.IndexOf(resourceIds, x.Id)).ToList();
    }

    private static async Task<List<ResourceItem>> GetBundleResourcesAsync(AppDbContext db, ResourceBundle bundle)
    {
        var resourceIds = ParseBundleResourceIds(bundle.ResourceIds);
        if (resourceIds.Length == 0)
        {
            return new List<ResourceItem>();
        }

        var now = DateTime.UtcNow;
        var items = await db.Resources.Include(x => x.Category).Where(x => resourceIds.Contains(x.Id) && x.IsActive && x.PublishedAt <= now).ToListAsync();
        return items.OrderBy(x => Array.IndexOf(resourceIds, x.Id)).ToList();
    }

    private static IQueryable<Campaign> GetActiveCampaignsQuery(AppDbContext db)
    {
        var now = DateTime.UtcNow;
        return db.Campaigns.Where(x => x.IsActive && x.StartsAt <= now && (x.EndsAt == null || x.EndsAt >= now));
    }

}
