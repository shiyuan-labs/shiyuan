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
    private static void MapAdminBannerArticleApi(RouteGroupBuilder admin)
    {
        admin.MapGet("/banners", async (string? search, int? page, int? pageSize, AppDbContext db) =>
        {
            var query = db.Banners.AsNoTracking().AsQueryable();
            if (!string.IsNullOrWhiteSpace(search))
            {
                var keyword = search.Trim();
                query = query.Where(x => x.Title.Contains(keyword) || x.Subtitle.Contains(keyword));
            }
            var ordered = query.OrderBy(x => x.SortOrder).ThenByDescending(x => x.CreatedAt);
            if (!page.HasValue && !pageSize.HasValue)
                return Results.Ok((await ordered.ToListAsync()).Select(ToBannerDto));

            var safePageSize = Math.Clamp(pageSize ?? 20, 1, 100);
            var safePage = Math.Max(page ?? 1, 1);
            var total = await query.CountAsync();
            var totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)safePageSize));
            safePage = Math.Min(safePage, totalPages);
            var items = await ordered.Skip((safePage - 1) * safePageSize).Take(safePageSize).ToListAsync();
            return Results.Ok(new { items = items.Select(ToBannerDto), total, page = safePage, pageSize = safePageSize, totalPages });
        });

        admin.MapPost("/banners", async (AdminUpsertBannerRequest request, AppDbContext db) =>
        {
            var banner = new Banner();
            ApplyBanner(banner, request);
            db.Banners.Add(banner);
            await db.SaveChangesAsync();
            return Results.Ok(ToBannerDto(banner));
        });

        admin.MapPut("/banners/{id:int}", async (int id, AdminUpsertBannerRequest request, AppDbContext db) =>
        {
            var banner = await db.Banners.FindAsync(id);
            if (banner is null) return Results.NotFound();
            ApplyBanner(banner, request);
            await db.SaveChangesAsync();
            return Results.Ok(ToBannerDto(banner));
        });

        admin.MapDelete("/banners/{id:int}", async (int id, AppDbContext db) =>
        {
            var banner = await db.Banners.FindAsync(id);
            if (banner is null) return Results.NotFound();
            db.Banners.Remove(banner);
            await db.SaveChangesAsync();
            return Results.Ok(new { deleted = true });
        });

        admin.MapGet("/articles", async (string? search, string? type, string? status, int? page, int? pageSize, AppDbContext db) =>
        {
            var query = db.Articles.AsNoTracking().AsQueryable();
            if (!string.IsNullOrWhiteSpace(search))
            {
                var keyword = search.Trim();
                query = query.Where(x => x.Title.Contains(keyword) || x.Slug.Contains(keyword));
            }
            if (!string.IsNullOrWhiteSpace(type) && Enum.TryParse<ArticleType>(type, true, out var articleType))
                query = query.Where(x => x.Type == articleType);
            if (!string.IsNullOrWhiteSpace(status) && Enum.TryParse<ArticleStatus>(status, true, out var articleStatus))
                query = query.Where(x => x.Status == articleStatus);
            var ordered = query.OrderByDescending(x => x.IsPinned).ThenByDescending(x => x.CreatedAt);
            if (!page.HasValue && !pageSize.HasValue)
                return Results.Ok((await ordered.ToListAsync()).Select(x => ToArticleDto(x, true, true)));

            var safePageSize = Math.Clamp(pageSize ?? 20, 1, 100);
            var safePage = Math.Max(page ?? 1, 1);
            var total = await query.CountAsync();
            var totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)safePageSize));
            safePage = Math.Min(safePage, totalPages);
            var items = await ordered.Skip((safePage - 1) * safePageSize).Take(safePageSize).ToListAsync();
            return Results.Ok(new { items = items.Select(x => ToArticleDto(x, true, true)), total, page = safePage, pageSize = safePageSize, totalPages });
        });

        admin.MapPost("/articles", async (AdminUpsertArticleRequest request, AppDbContext db) =>
        {
            var article = new Article();
            ApplyArticle(article, request);
            db.Articles.Add(article);
            await db.SaveChangesAsync();
            return Results.Ok(ToArticleDto(article, true, true));
        });

        admin.MapPut("/articles/{id:int}", async (int id, AdminUpsertArticleRequest request, AppDbContext db) =>
        {
            var article = await db.Articles.FindAsync(id);
            if (article is null) return Results.NotFound();
            ApplyArticle(article, request);
            await db.SaveChangesAsync();
            return Results.Ok(ToArticleDto(article, true, true));
        });

        admin.MapDelete("/articles/{id:int}", async (int id, AppDbContext db) =>
        {
            var article = await db.Articles.FindAsync(id);
            if (article is null) return Results.NotFound();
            db.Articles.Remove(article);
            await db.SaveChangesAsync();
            return Results.Ok(new { deleted = true });
        });

        admin.MapPost("/articles/{id:int}/publish", async (int id, AppDbContext db) =>
        {
            var article = await db.Articles.FindAsync(id);
            if (article is null) return Results.NotFound();
            article.Status = ArticleStatus.Published;
            article.PublishedAt ??= DateTime.UtcNow;
            article.UpdatedAt = DateTime.UtcNow;
            await db.SaveChangesAsync();
            return Results.Ok(ToArticleDto(article, true, true));
        });

        admin.MapPost("/articles/{id:int}/unpublish", async (int id, AppDbContext db) =>
        {
            var article = await db.Articles.FindAsync(id);
            if (article is null) return Results.NotFound();
            article.Status = ArticleStatus.Draft;
            article.PublishedAt = null;
            article.UpdatedAt = DateTime.UtcNow;
            await db.SaveChangesAsync();
            return Results.Ok(ToArticleDto(article, true, true));
        });
    }

}
