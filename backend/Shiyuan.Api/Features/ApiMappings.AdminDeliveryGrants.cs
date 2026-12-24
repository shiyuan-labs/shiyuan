using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Contracts;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static void MapAdminDeliveryGrantApi(RouteGroupBuilder admin)
    {
        admin.MapGet("/delivery-grants", async (string? search, string? status, bool? needsReissue, int? page, int? pageSize, AppDbContext db) =>
        {
            var now = DateTime.UtcNow;
            var query = from grant in db.ResourceDeliveryGrants.AsNoTracking()
                        join user in db.Users on grant.UserId equals user.Id
                        join resource in db.Resources on grant.ResourceItemId equals resource.Id
                        join order in db.Orders on grant.OrderId equals order.Id into orders
                        from order in orders.DefaultIfEmpty()
                        select new
                        {
                            grant.Id,
                            grant.UserId,
                            UserName = user.Name,
                            UserEmail = user.Email,
                            grant.ResourceItemId,
                            ResourceTitle = resource.Title,
                            ResourceSlug = resource.Slug,
                            MaxOpenCount = resource.DeliveryMaxOpenCount,
                            DeliveryExpireDays = resource.DeliveryExpireDays,
                            grant.OrderId,
                            OrderNo = order == null ? null : order.OrderNo,
                            grant.ExpiresAt,
                            grant.RemainingOpenCount,
                            grant.ReissueCount,
                            grant.LastOpenedAt,
                            grant.GraceUntil,
                            grant.IsActive,
                            grant.CreatedAt
                        };

            var hasSearch = !string.IsNullOrWhiteSpace(search);
            if (hasSearch)
            {
                var keyword = search.Trim();
                query = query.Where(x => x.UserEmail.Contains(keyword)
                    || (x.OrderNo != null && x.OrderNo.Contains(keyword)));
            }

            var normalizedStatus = status?.Trim().ToLowerInvariant();
            if (needsReissue == true && !hasSearch && string.IsNullOrWhiteSpace(normalizedStatus))
            {
                query = query.Where(x => x.IsActive
                    && (x.ExpiresAt < now
                        || (x.RemainingOpenCount <= 0 && (x.GraceUntil == null || x.GraceUntil < now))));
            }

            query = normalizedStatus switch
            {
                "available" => query.Where(x => x.IsActive && x.ExpiresAt >= now && (x.RemainingOpenCount > 0 || (x.GraceUntil != null && x.GraceUntil >= now))),
                "exhausted" => query.Where(x => x.IsActive && x.ExpiresAt >= now && x.RemainingOpenCount <= 0 && (x.GraceUntil == null || x.GraceUntil < now)),
                "expired" => query.Where(x => x.IsActive && x.ExpiresAt < now),
                "inactive" => query.Where(x => !x.IsActive),
                _ => query
            };

            var safePageSize = Math.Clamp(pageSize ?? 20, 1, 100);
            var safePage = Math.Max(page ?? 1, 1);
            var total = await query.CountAsync();
            var totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)safePageSize));
            safePage = Math.Min(safePage, totalPages);
            var rows = await query
                .OrderByDescending(x => x.ExpiresAt)
                .ThenByDescending(x => x.Id)
                .Skip((safePage - 1) * safePageSize)
                .Take(safePageSize)
                .ToListAsync();

            var items = rows.Select(x => new
            {
                x.Id,
                x.UserId,
                x.UserName,
                x.UserEmail,
                x.ResourceItemId,
                x.ResourceTitle,
                x.ResourceSlug,
                x.MaxOpenCount,
                x.DeliveryExpireDays,
                x.OrderId,
                x.OrderNo,
                x.ExpiresAt,
                x.RemainingOpenCount,
                x.ReissueCount,
                x.LastOpenedAt,
                x.GraceUntil,
                x.IsActive,
                x.CreatedAt,
                status = GetGrantStatus(x.IsActive, x.ExpiresAt, x.RemainingOpenCount, x.GraceUntil, now)
            });

            return Results.Ok(new { items, total, page = safePage, pageSize = safePageSize, totalPages });
        });

        admin.MapPost("/delivery-grants/{id:int}/reissue", async (int id, AdminReissueDeliveryGrantRequest request, HttpContext context, AppDbContext db) =>
        {
            if (string.IsNullOrWhiteSpace(request.Reason))
                return Results.BadRequest(new { message = "请填写补发原因" });
            if (request.RemainingOpenCount is < 0)
                return Results.BadRequest(new { message = "查看次数不能小于 0" });
            if (request.ExtendDays is < 1 or > 3650)
                return Results.BadRequest(new { message = "延长天数必须在 1 到 3650 之间" });

            var grant = await db.ResourceDeliveryGrants.FindAsync(id);
            if (grant is null) return Results.NotFound();
            var resource = await db.Resources.FindAsync(grant.ResourceItemId);
            if (resource is null) return Results.NotFound();

            var before = $"状态={GetGrantStatus(grant.IsActive, grant.ExpiresAt, grant.RemainingOpenCount, grant.GraceUntil, DateTime.UtcNow)}，剩余={grant.RemainingOpenCount}，到期={grant.ExpiresAt:yyyy-MM-dd HH:mm}，补发次数={grant.ReissueCount}";
            grant.RemainingOpenCount = request.RemainingOpenCount ?? resource.DeliveryMaxOpenCount;
            grant.ExpiresAt = DateTime.UtcNow.AddDays(request.ExtendDays ?? resource.DeliveryExpireDays);
            grant.LastOpenedAt = null;
            grant.GraceUntil = null;
            grant.ReminderSentAt = null;
            grant.IsActive = true;
            if (request.ResetReissueCount) grant.ReissueCount = 0;
            await db.SaveChangesAsync();

            await WriteAuditLogAsync(db, context, "DeliveryGrantReissued", "ResourceDeliveryGrant", grant.Id.ToString(), $"后台补发查看次数：用户 {grant.UserId}，资源 {resource.Title}，原因：{request.Reason.Trim()}；之前：{before}；之后：剩余={grant.RemainingOpenCount}，到期={grant.ExpiresAt:yyyy-MM-dd HH:mm}，补发次数={grant.ReissueCount}");
            return Results.Ok(new
            {
                grant.Id,
                grant.RemainingOpenCount,
                grant.ExpiresAt,
                grant.ReissueCount,
                grant.IsActive
            });
        });


        admin.MapPost("/delivery-grants/batch-reissue", async (AdminBatchReissueDeliveryGrantsRequest request, HttpContext context, AppDbContext db) =>
        {
            var ids = (request.Ids ?? Array.Empty<int>()).Distinct().ToArray();
            if (ids.Length == 0) return Results.BadRequest(new { message = "请选择要补发的交付凭证" });
            if (string.IsNullOrWhiteSpace(request.Reason)) return Results.BadRequest(new { message = "请填写补发原因" });

            var grants = await db.ResourceDeliveryGrants.Where(x => ids.Contains(x.Id)).ToListAsync();
            if (grants.Count == 0) return Results.NotFound();
            var resourceIds = grants.Select(x => x.ResourceItemId).Distinct().ToArray();
            var resources = await db.Resources.Where(x => resourceIds.Contains(x.Id)).ToDictionaryAsync(x => x.Id);
            var now = DateTime.UtcNow;
            foreach (var grant in grants)
            {
                var resource = resources.GetValueOrDefault(grant.ResourceItemId);
                grant.RemainingOpenCount = resource?.DeliveryMaxOpenCount ?? grant.RemainingOpenCount;
                grant.ExpiresAt = now.AddDays(resource?.DeliveryExpireDays ?? 30);
                grant.LastOpenedAt = null;
                grant.GraceUntil = null;
                grant.ReissueCount += 1;
                grant.IsActive = true;
                grant.ReminderSentAt = null;
            }
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "DeliveryGrantsBatchReissued", "ResourceDeliveryGrant", string.Join(',', ids), $"批量补发交付凭证 {grants.Count} 条，原因：{request.Reason.Trim()}");
            return Results.Ok(new { reissued = grants.Count });
        });

        admin.MapGet("/delivery-open-logs", async (string? search, string? result, int? page, int? pageSize, AppDbContext db) =>
        {
            var query = from log in db.ResourceDeliveryOpenLogs.AsNoTracking()
                        join user in db.Users on log.UserId equals user.Id
                        join resource in db.Resources on log.ResourceItemId equals resource.Id
                        join order in db.Orders on log.OrderId equals order.Id into orders
                        from order in orders.DefaultIfEmpty()
                        select new
                        {
                            log.Id,
                            log.GrantId,
                            log.UserId,
                            UserName = user.Name,
                            UserEmail = user.Email,
                            log.ResourceItemId,
                            ResourceTitle = resource.Title,
                            ResourceSlug = resource.Slug,
                            log.OrderId,
                            OrderNo = order == null ? null : order.OrderNo,
                            log.Result,
                            log.Message,
                            log.IpAddress,
                            log.UserAgent,
                            log.CreatedAt
                        };

            if (!string.IsNullOrWhiteSpace(search))
            {
                var keyword = search.Trim();
                query = query.Where(x => x.UserName.Contains(keyword)
                    || x.UserEmail.Contains(keyword)
                    || x.ResourceTitle.Contains(keyword)
                    || x.ResourceSlug.Contains(keyword)
                    || (x.OrderNo != null && x.OrderNo.Contains(keyword))
                    || x.IpAddress.Contains(keyword)
                    || x.Message.Contains(keyword));
            }
            if (!string.IsNullOrWhiteSpace(result)) query = query.Where(x => x.Result == result.Trim());

            var ordered = query.OrderByDescending(x => x.Id);
            var safePageSize = Math.Clamp(pageSize ?? 20, 1, 100);
            var safePage = Math.Max(page ?? 1, 1);
            var total = await ordered.CountAsync();
            var totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)safePageSize));
            safePage = Math.Min(safePage, totalPages);
            var items = await ordered.Skip((safePage - 1) * safePageSize).Take(safePageSize).ToListAsync();
            return Results.Ok(new { items, total, page = safePage, pageSize = safePageSize, totalPages });
        });
    }

    private static string GetGrantStatus(bool isActive, DateTime expiresAt, int remainingOpenCount, DateTime? graceUntil, DateTime now)
    {
        if (!isActive) return "inactive";
        if (expiresAt < now) return "expired";
        if (remainingOpenCount > 0 || (graceUntil.HasValue && graceUntil.Value >= now)) return "available";
        return "exhausted";
    }
}
