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
    private static void MapAdminContentCampaignsApi(RouteGroupBuilder admin)
    {
        admin.MapGet("/topics", async (string? search, bool? isActive, int? page, int? pageSize, AppDbContext db) =>
        {
            var query = db.Topics.AsNoTracking().AsQueryable();
            if (!string.IsNullOrWhiteSpace(search))
            {
                var keyword = search.Trim();
                query = query.Where(x => x.Title.Contains(keyword) || x.Slug.Contains(keyword));
            }
            if (isActive.HasValue) query = query.Where(x => x.IsActive == isActive.Value);
            var ordered = query.OrderByDescending(x => x.IsFeatured).ThenBy(x => x.SortOrder).ThenByDescending(x => x.CreatedAt);
            if (!page.HasValue && !pageSize.HasValue)
                return Results.Ok((await ordered.ToListAsync()).Select(x => ToTopicDto(x, true)));

            var safePageSize = Math.Clamp(pageSize ?? 20, 1, 100);
            var safePage = Math.Max(page ?? 1, 1);
            var total = await query.CountAsync();
            var totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)safePageSize));
            safePage = Math.Min(safePage, totalPages);
            var items = await ordered.Skip((safePage - 1) * safePageSize).Take(safePageSize).ToListAsync();
            return Results.Ok(new { items = items.Select(x => ToTopicDto(x, true)), total, page = safePage, pageSize = safePageSize, totalPages });
        });

        admin.MapPost("/topics", async (AdminUpsertTopicPageRequest request, AppDbContext db) =>
        {
            var validation = ValidateTopicPageRequest(request);
            if (!validation.Success) return Results.BadRequest(new { message = validation.ErrorMessage });
            if (await db.Topics.AnyAsync(x => x.Slug == request.Slug.Trim())) return Results.BadRequest(new { message = "专题页 slug 已存在" });
            var topic = new TopicPage();
            ApplyTopicPage(topic, request);
            db.Topics.Add(topic);
            await db.SaveChangesAsync();
            return Results.Ok(ToTopicDto(topic, true));
        });

        admin.MapPut("/topics/{id:int}", async (int id, AdminUpsertTopicPageRequest request, AppDbContext db) =>
        {
            var topic = await db.Topics.FindAsync(id);
            if (topic is null) return Results.NotFound();
            var validation = ValidateTopicPageRequest(request);
            if (!validation.Success) return Results.BadRequest(new { message = validation.ErrorMessage });
            if (await db.Topics.AnyAsync(x => x.Slug == request.Slug.Trim() && x.Id != id)) return Results.BadRequest(new { message = "专题页 slug 已存在" });
            ApplyTopicPage(topic, request);
            await db.SaveChangesAsync();
            return Results.Ok(ToTopicDto(topic, true));
        });

        admin.MapDelete("/topics/{id:int}", async (int id, AppDbContext db) =>
        {
            var topic = await db.Topics.FindAsync(id);
            if (topic is null) return Results.NotFound();
            db.Topics.Remove(topic);
            await db.SaveChangesAsync();
            return Results.Ok(new { deleted = true });
        });

        admin.MapGet("/campaigns", async (string? search, bool? isActive, int? page, int? pageSize, AppDbContext db) =>
        {
            var query = db.Campaigns.AsNoTracking().AsQueryable();
            if (!string.IsNullOrWhiteSpace(search))
            {
                var keyword = search.Trim();
                query = query.Where(x => x.Title.Contains(keyword) || x.Slug.Contains(keyword) || x.Placement.Contains(keyword));
            }
            if (isActive.HasValue) query = query.Where(x => x.IsActive == isActive.Value);
            var ordered = query.OrderBy(x => x.SortOrder).ThenByDescending(x => x.CreatedAt);
            if (!page.HasValue && !pageSize.HasValue)
                return Results.Ok((await ordered.ToListAsync()).Select(x => ToCampaignDto(x)));

            var safePageSize = Math.Clamp(pageSize ?? 20, 1, 100);
            var safePage = Math.Max(page ?? 1, 1);
            var total = await query.CountAsync();
            var totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)safePageSize));
            safePage = Math.Min(safePage, totalPages);
            var items = await ordered.Skip((safePage - 1) * safePageSize).Take(safePageSize).ToListAsync();
            return Results.Ok(new { items = items.Select(x => ToCampaignDto(x)), total, page = safePage, pageSize = safePageSize, totalPages });
        });

        admin.MapPost("/campaigns", async (AdminUpsertCampaignRequest request, HttpContext context, AppDbContext db) =>
        {
            var validation = ValidateCampaignRequest(request);
            if (!validation.Success) return Results.BadRequest(new { message = validation.ErrorMessage });
            var targetResourceIds = ResolveCampaignResourceIds(request);
            if (targetResourceIds.Length > 0
                && await db.Resources.CountAsync(x => targetResourceIds.Contains(x.Id) && x.IsActive) != targetResourceIds.Length)
                return Results.BadRequest(new { message = "拼团目标资源不存在或已下架" });
            if (!string.IsNullOrWhiteSpace(request.TopicSlug)
                && !await db.Topics.AnyAsync(x => x.Slug == request.TopicSlug.Trim()))
                return Results.BadRequest(new { message = "关联专题不存在，请从已有专题中选择" });
            if (await db.Campaigns.AnyAsync(x => x.Slug == request.Slug.Trim())) return Results.BadRequest(new { message = "活动 slug 已存在" });
            var campaign = new Campaign();
            ApplyCampaign(campaign, request);
            db.Campaigns.Add(campaign);
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "CampaignCreated", "Campaign", campaign.Id.ToString(), $"创建活动：{campaign.Title} ({campaign.Slug})");
            return Results.Ok(ToCampaignDto(campaign));
        });

        admin.MapPut("/campaigns/{id:int}", async (int id, AdminUpsertCampaignRequest request, HttpContext context, AppDbContext db) =>
        {
            var campaign = await db.Campaigns.FindAsync(id);
            if (campaign is null) return Results.NotFound();
            var validation = ValidateCampaignRequest(request);
            if (!validation.Success) return Results.BadRequest(new { message = validation.ErrorMessage });
            var targetResourceIds = ResolveCampaignResourceIds(request);
            if (targetResourceIds.Length > 0
                && await db.Resources.CountAsync(x => targetResourceIds.Contains(x.Id) && x.IsActive) != targetResourceIds.Length)
                return Results.BadRequest(new { message = "拼团目标资源不存在或已下架" });
            if (!string.IsNullOrWhiteSpace(request.TopicSlug)
                && !await db.Topics.AnyAsync(x => x.Slug == request.TopicSlug.Trim()))
                return Results.BadRequest(new { message = "关联专题不存在，请从已有专题中选择" });
            if (await db.Campaigns.AnyAsync(x => x.Slug == request.Slug.Trim() && x.Id != id)) return Results.BadRequest(new { message = "活动 slug 已存在" });
            var before = $"{campaign.Title} / {campaign.Slug} / active={campaign.IsActive}";
            ApplyCampaign(campaign, request);
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "CampaignUpdated", "Campaign", campaign.Id.ToString(), $"更新活动；之前：{before}；之后：{campaign.Title} / {campaign.Slug} / active={campaign.IsActive}");
            return Results.Ok(ToCampaignDto(campaign));
        });

        admin.MapDelete("/campaigns/{id:int}", async (int id, HttpContext context, AppDbContext db) =>
        {
            var campaign = await db.Campaigns.FindAsync(id);
            if (campaign is null) return Results.NotFound();
            var title = campaign.Title;
            db.Campaigns.Remove(campaign);
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "CampaignDeleted", "Campaign", id.ToString(), $"删除活动：{title}");
            return Results.Ok(new { deleted = true });
        });

    }
}
