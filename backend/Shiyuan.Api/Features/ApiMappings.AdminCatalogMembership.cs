using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using System.Text;
using Shiyuan.Api.Contracts;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Infrastructure;
using Shiyuan.Api.Platform.Cache;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static void MapAdminCatalogMembershipApi(RouteGroupBuilder admin)
    {
        admin.MapGet("/categories", async (string? search, int? page, int? pageSize, AppDbContext db) =>
        {
            var safePageSize = Math.Clamp(pageSize ?? 20, 1, 100);
            var safePage = Math.Max(page ?? 1, 1);
            var query = db.Categories.AsNoTracking().AsQueryable();
            if (!string.IsNullOrWhiteSpace(search))
            {
                var keyword = search.Trim();
                query = query.Where(x => x.Name.Contains(keyword) || x.Slug.Contains(keyword));
            }

            var total = await query.CountAsync();
            var totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)safePageSize));
            safePage = Math.Min(safePage, totalPages);
            var categories = await query.OrderBy(x => x.Id).Skip((safePage - 1) * safePageSize).Take(safePageSize).ToListAsync();
            var categoryIds = categories.Select(x => x.Id).ToList();
            var resourceCounts = await db.Resources.Where(x => categoryIds.Contains(x.CategoryId))
                .GroupBy(x => x.CategoryId)
                .Select(x => new { CategoryId = x.Key, Count = x.Count() })
                .ToDictionaryAsync(x => x.CategoryId, x => x.Count);
            return Results.Ok(new
            {
                items = categories.Select(category => new
                {
                    category.Id,
                    category.Name,
                    category.Slug,
                    category.Description,
                    category.Icon,
                    category.AccentColor,
                    resourceCount = resourceCounts.GetValueOrDefault(category.Id, 0)
                }),
                total,
                page = safePage,
                pageSize = safePageSize,
                totalPages
            });
        });

        admin.MapPost("/categories", async (AdminUpsertCategoryRequest request, HttpContext context, AppDbContext db, ICacheService cache) =>
        {
            var category = new Category();
            ApplyCategory(category, request);
            db.Categories.Add(category);
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "CategoryCreated", "Category", category.Id.ToString(), $"创建分类：{category.Name}");
            cache.Remove(CacheKeys.PublicCategories);
            return Results.Ok(ToCategoryDto(category));
        });

        admin.MapPut("/categories/{id:int}", async (int id, AdminUpsertCategoryRequest request, HttpContext context, AppDbContext db, ICacheService cache) =>
        {
            var category = await db.Categories.FindAsync(id);
            if (category is null) return Results.NotFound();
            var before = $"{category.Name} / {category.Slug}";
            ApplyCategory(category, request);
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "CategoryUpdated", "Category", category.Id.ToString(), $"更新分类；之前：{before}；之后：{category.Name} / {category.Slug}");
            cache.Remove(CacheKeys.PublicCategories);
            return Results.Ok(ToCategoryDto(category));
        });

        admin.MapDelete("/categories/{id:int}", async (int id, HttpContext context, AppDbContext db, ICacheService cache) =>
        {
            if (await db.Resources.AnyAsync(x => x.CategoryId == id)) return Results.BadRequest(new { message = "该分类下仍有关联资源，无法删除" });
            var category = await db.Categories.FindAsync(id);
            if (category is null) return Results.NotFound();
            var name = category.Name;
            db.Categories.Remove(category);
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "CategoryDeleted", "Category", id.ToString(), $"删除分类：{name}");
            cache.Remove(CacheKeys.PublicCategories);
            return Results.Ok(new { deleted = true });
        });

        admin.MapGet("/membership-plans", async (string? search, int? page, int? pageSize, AppDbContext db) =>
        {
            var safePageSize = Math.Clamp(pageSize ?? 20, 1, 100);
            var safePage = Math.Max(page ?? 1, 1);
            var query = db.MembershipPlans.AsNoTracking().AsQueryable();
            if (!string.IsNullOrWhiteSpace(search))
            {
                var keyword = search.Trim();
                query = query.Where(x => x.Name.Contains(keyword) || x.Slug.Contains(keyword));
            }

            var total = await query.CountAsync();
            var totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)safePageSize));
            safePage = Math.Min(safePage, totalPages);
            var plans = await query.OrderBy(x => x.Price).Skip((safePage - 1) * safePageSize).Take(safePageSize).ToListAsync();
            var planIds = plans.Select(x => x.Id).ToList();
            var now = DateTime.UtcNow;
            var subscriptionCounts = await db.MembershipSubscriptions.Where(x => planIds.Contains(x.MembershipPlanId) && x.IsActive && x.StartsAt <= now && (x.ExpiresAt == null || x.ExpiresAt >= now))
                .GroupBy(x => x.MembershipPlanId)
                .Select(x => new { MembershipPlanId = x.Key, Count = x.Count() })
                .ToDictionaryAsync(x => x.MembershipPlanId, x => x.Count);
            return Results.Ok(new
            {
                items = plans.Select(plan => new
            {
                plan.Id,
                plan.Name,
                plan.Slug,
                plan.DurationDays,
                plan.Price,
                plan.DiscountRate,
                maxDiscountRate = GetMaxVipDiscountRate(plan),
                plan.Description,
                plan.IsLifetime,
                plan.Badge,
                activeSubscribers = subscriptionCounts.GetValueOrDefault(plan.Id, 0)
            }),
                total,
                page = safePage,
                pageSize = safePageSize,
                totalPages
            });
        });

        admin.MapPost("/membership-plans", async (AdminUpsertMembershipPlanRequest request, HttpContext context, AppDbContext db) =>
        {
            var validation = ValidateMembershipPlanRequest(request);
            if (!validation.Success) return Results.BadRequest(new { message = validation.ErrorMessage });
            var plan = new MembershipPlan();
            ApplyMembershipPlan(plan, request);
            db.MembershipPlans.Add(plan);
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "MembershipPlanCreated", "MembershipPlan", plan.Id.ToString(), $"创建会员套餐：{plan.Name}，价格={plan.Price}，折扣率={plan.DiscountRate}");
            return Results.Ok(ToMembershipPlanDto(plan));
        });

        admin.MapPut("/membership-plans/{id:int}", async (int id, AdminUpsertMembershipPlanRequest request, HttpContext context, AppDbContext db) =>
        {
            var plan = await db.MembershipPlans.FindAsync(id);
            if (plan is null) return Results.NotFound();
            var validation = ValidateMembershipPlanRequest(request);
            if (!validation.Success) return Results.BadRequest(new { message = validation.ErrorMessage });
            var before = $"{plan.Name}，价格={plan.Price}，折扣率={plan.DiscountRate}，终身={plan.IsLifetime}";
            ApplyMembershipPlan(plan, request);
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "MembershipPlanUpdated", "MembershipPlan", plan.Id.ToString(), $"更新会员套餐；之前：{before}；之后：{plan.Name}，价格={plan.Price}，折扣率={plan.DiscountRate}，终身={plan.IsLifetime}");
            return Results.Ok(ToMembershipPlanDto(plan));
        });

        admin.MapDelete("/membership-plans/{id:int}", async (int id, HttpContext context, AppDbContext db) =>
        {
            if (await db.MembershipSubscriptions.AnyAsync(x => x.MembershipPlanId == id) || await db.OrderItems.AnyAsync(x => x.MembershipPlanId == id))
                return Results.BadRequest(new { message = "该套餐已有订阅或订单记录，无法删除" });
            var plan = await db.MembershipPlans.FindAsync(id);
            if (plan is null) return Results.NotFound();
            var name = plan.Name;
            db.MembershipPlans.Remove(plan);
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "MembershipPlanDeleted", "MembershipPlan", id.ToString(), $"删除会员套餐：{name}");
            return Results.Ok(new { deleted = true });
        });
    }

}
