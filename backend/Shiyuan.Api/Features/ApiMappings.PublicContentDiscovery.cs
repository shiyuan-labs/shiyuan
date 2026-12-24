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
    private static void MapPublicContentDiscoveryApi(RouteGroupBuilder api)
    {
        api.MapGet("/articles", async (AppDbContext db, string? type) =>
        {
            var query = db.Articles.Where(x => x.Status == ArticleStatus.Published);
            if (Enum.TryParse<ArticleType>(type, true, out var articleType))
                query = query.Where(x => x.Type == articleType);
            var items = await query.OrderByDescending(x => x.IsPinned)
                .ThenByDescending(x => x.PublishedAt ?? x.CreatedAt)
                .ToListAsync();
            return Results.Ok(items.Select(x => ToArticleDto(x)));
        });

        api.MapGet("/articles/{slug}", async (string slug, AppDbContext db) =>
        {
            var article = await db.Articles.FirstOrDefaultAsync(x => x.Slug == slug && x.Status == ArticleStatus.Published);
            if (article is null) return Results.NotFound();
            var resourceIds = ParseArticleResourceIds(article.ResourceIds);
            var now = DateTime.UtcNow;
            var resources = await db.Resources.Include(x => x.Category)
                .Where(x => x.IsActive && x.PublishedAt <= now && resourceIds.Contains(x.Id))
                .ToListAsync();
            return Results.Ok(new
            {
                article.Id,
                article.Title,
                article.Slug,
                article.Excerpt,
                article.Content,
                article.CoverImage,
                article.Type,
                article.IsPinned,
                article.CreatedAt,
                resourceIds,
                resources = resources.OrderBy(x => Array.IndexOf(resourceIds, x.Id)).Select(x => ToResourceCardDto(
                    x,
                    false,
                    false,
                    GetInventoryAvailable(x),
                    CalculatePriceForVip(x, null),
                    false,
                    IsConsignment(x)))
            });
        });

        api.MapGet("/topics", async (AppDbContext db) =>
        {
            var items = await db.Topics.Where(x => x.IsActive).OrderByDescending(x => x.IsFeatured).ThenBy(x => x.SortOrder).ThenByDescending(x => x.CreatedAt).ToListAsync();
            return Results.Ok(items.Select(x => ToTopicDto(x)));
        });

        api.MapGet("/topics/{slug}", async (string slug, HttpContext context, AppDbContext db) =>
        {
            var topic = await db.Topics.FirstOrDefaultAsync(x => x.Slug == slug && x.IsActive);
            if (topic is null) return Results.NotFound();
            var userId = context.User.Identity?.IsAuthenticated == true ? context.User.GetUserId() : 0;
            var vip = userId > 0 ? await GetActiveVipAsync(db, userId) : null;
            var resources = await GetTopicResourcesAsync(db, topic);
            return Results.Ok(new
            {
                topic = ToTopicDto(topic, true),
                resources = resources.Select(x => ToResourceCardDto(
                    x,
                    false,
                    false,
                    GetInventoryAvailable(x),
                    CalculatePriceForVip(x, vip),
                    IsVipFree(x, vip),
                    IsConsignment(x)))
            });
        });
    }

}
