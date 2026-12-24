using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Contracts;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static void MapAdminMembershipSubscriptionApi(RouteGroupBuilder admin)
    {
        admin.MapGet("/membership-subscriptions", async (string? search, string? status, int? page, int? pageSize, AppDbContext db) =>
        {
            var now = DateTime.UtcNow;
            var query = from subscription in db.MembershipSubscriptions.AsNoTracking()
                        join user in db.Users on subscription.UserId equals user.Id
                        join plan in db.MembershipPlans on subscription.MembershipPlanId equals plan.Id
                        select new
                        {
                            subscription.Id,
                            subscription.UserId,
                            UserName = user.Name,
                            UserEmail = user.Email,
                            subscription.MembershipPlanId,
                            PlanName = plan.Name,
                            PlanIsLifetime = plan.IsLifetime,
                            subscription.StartsAt,
                            subscription.ExpiresAt,
                            subscription.IsActive,
                            subscription.CreatedAt,
                            subscription.ReminderSentAt
                        };

            if (!string.IsNullOrWhiteSpace(search))
            {
                var keyword = search.Trim();
                query = query.Where(x => x.UserName.Contains(keyword) || x.UserEmail.Contains(keyword) || x.PlanName.Contains(keyword));
            }

            var normalizedStatus = status?.Trim().ToLowerInvariant();
            query = normalizedStatus switch
            {
                "active" => query.Where(x => x.IsActive && x.StartsAt <= now && (x.ExpiresAt == null || x.ExpiresAt >= now)),
                "scheduled" => query.Where(x => x.IsActive && x.StartsAt > now),
                "expired" => query.Where(x => x.ExpiresAt != null && x.ExpiresAt < now),
                "cancelled" => query.Where(x => !x.IsActive),
                _ => query
            };

            var safePageSize = Math.Clamp(pageSize ?? 20, 1, 100);
            var safePage = Math.Max(page ?? 1, 1);
            var total = await query.CountAsync();
            var totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)safePageSize));
            safePage = Math.Min(safePage, totalPages);
            var rows = await query
                .OrderByDescending(x => x.IsActive)
                .ThenByDescending(x => x.CreatedAt)
                .Skip((safePage - 1) * safePageSize)
                .Take(safePageSize)
                .ToListAsync();

            var items = rows.Select(x => new
            {
                x.Id,
                x.UserId,
                x.UserName,
                x.UserEmail,
                x.MembershipPlanId,
                x.PlanName,
                x.PlanIsLifetime,
                x.StartsAt,
                x.ExpiresAt,
                x.IsActive,
                x.CreatedAt,
                x.ReminderSentAt,
                status = GetMembershipStatus(x.IsActive, x.StartsAt, x.ExpiresAt, now)
            });

            return Results.Ok(new { items, total, page = safePage, pageSize = safePageSize, totalPages });
        });

        admin.MapPost("/users/{id:int}/membership-grant", async (int id, AdminGrantMembershipRequest request, HttpContext context, AppDbContext db) =>
        {
            var user = await db.Users.FindAsync(id);
            if (user is null) return Results.NotFound();
            if (!await CanManageTargetUserAsync(db, context, user))
                return Results.Json(new { message = "只有超级管理员可以操作管理员账号" }, statusCode: StatusCodes.Status403Forbidden);
            if (user.DisabledAt.HasValue) return Results.BadRequest(new { message = "账号已禁用或注销，无法赠送会员" });
            var plan = await db.MembershipPlans.FindAsync(request.PlanId);
            if (plan is null) return Results.BadRequest(new { message = "会员套餐不存在" });
            var days = request.Days ?? plan.DurationDays;
            if (!plan.IsLifetime && days is < 1 or > 3650)
                return Results.BadRequest(new { message = "赠送天数必须在 1 到 3650 之间" });

            var now = DateTime.UtcNow;
            var active = await db.MembershipSubscriptions
                .Where(x => x.UserId == id && x.IsActive && x.StartsAt <= now && (x.ExpiresAt == null || x.ExpiresAt >= now))
                .ToListAsync();
            foreach (var subscription in active) subscription.IsActive = false;

            var granted = new MembershipSubscription
            {
                UserId = id,
                MembershipPlanId = plan.Id,
                StartsAt = now,
                ExpiresAt = plan.IsLifetime ? null : now.AddDays(days),
                IsActive = true
            };
            db.MembershipSubscriptions.Add(granted);
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "MembershipGranted", "User", id.ToString(), $"后台赠送会员：用户 {user.Email}，套餐 {plan.Name}，天数={(plan.IsLifetime ? "终身" : days.ToString())}，备注：{request.Note?.Trim() ?? string.Empty}");
            return Results.Ok(ToMembershipSubscriptionAdminDto(granted, user, plan, now));
        });

        admin.MapPost("/membership-subscriptions/{id:int}/extend", async (int id, AdminExtendMembershipRequest request, HttpContext context, AppDbContext db) =>
        {
            if (request.Days is < 1 or > 3650) return Results.BadRequest(new { message = "延长天数必须在 1 到 3650 之间" });
            var subscription = await db.MembershipSubscriptions.FindAsync(id);
            if (subscription is null) return Results.NotFound();
            var targetUser = await db.Users.FindAsync(subscription.UserId);
            if (targetUser is not null && !await CanManageTargetUserAsync(db, context, targetUser))
                return Results.Json(new { message = "只有超级管理员可以操作管理员账号" }, statusCode: StatusCodes.Status403Forbidden);
            var plan = await db.MembershipPlans.FindAsync(subscription.MembershipPlanId);
            if (plan is null) return Results.BadRequest(new { message = "会员套餐不存在" });
            if (plan.IsLifetime) return Results.BadRequest(new { message = "终身会员无需延长" });
            var now = DateTime.UtcNow;
            var currentEnd = subscription.ExpiresAt is not null && subscription.ExpiresAt > now ? subscription.ExpiresAt.Value : now;
            subscription.ExpiresAt = currentEnd.AddDays(request.Days);
            subscription.IsActive = true;
            subscription.ReminderSentAt = null;
            await db.SaveChangesAsync();
            var user = await db.Users.FindAsync(subscription.UserId);
            await WriteAuditLogAsync(db, context, "MembershipExtended", "MembershipSubscription", id.ToString(), $"延长会员：用户 {user?.Email ?? subscription.UserId.ToString()}，套餐 {plan.Name}，增加 {request.Days} 天，备注：{request.Note?.Trim() ?? string.Empty}");
            return Results.Ok(ToMembershipSubscriptionAdminDto(subscription, user, plan, now));
        });

        admin.MapPost("/membership-subscriptions/{id:int}/cancel", async (int id, AdminCancelMembershipRequest request, HttpContext context, AppDbContext db) =>
        {
            var subscription = await db.MembershipSubscriptions.FindAsync(id);
            if (subscription is null) return Results.NotFound();
            var plan = await db.MembershipPlans.FindAsync(subscription.MembershipPlanId);
            var user = await db.Users.FindAsync(subscription.UserId);
            if (user is not null && !await CanManageTargetUserAsync(db, context, user))
                return Results.Json(new { message = "只有超级管理员可以操作管理员账号" }, statusCode: StatusCodes.Status403Forbidden);
            var now = DateTime.UtcNow;
            subscription.IsActive = false;
            subscription.ExpiresAt = now;
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "MembershipCancelled", "MembershipSubscription", id.ToString(), $"取消会员：用户 {user?.Email ?? subscription.UserId.ToString()}，套餐 {plan?.Name ?? subscription.MembershipPlanId.ToString()}，备注：{request.Note?.Trim() ?? string.Empty}");
            return Results.Ok(ToMembershipSubscriptionAdminDto(subscription, user, plan, now));
        });
    }

    private static object ToMembershipSubscriptionAdminDto(MembershipSubscription subscription, User? user, MembershipPlan? plan, DateTime now) => new
    {
        subscription.Id,
        subscription.UserId,
        UserName = user?.Name ?? string.Empty,
        UserEmail = user?.Email ?? string.Empty,
        subscription.MembershipPlanId,
        PlanName = plan?.Name ?? string.Empty,
        PlanIsLifetime = plan?.IsLifetime ?? false,
        subscription.StartsAt,
        subscription.ExpiresAt,
        subscription.IsActive,
        subscription.CreatedAt,
        subscription.ReminderSentAt,
        status = GetMembershipStatus(subscription.IsActive, subscription.StartsAt, subscription.ExpiresAt, now)
    };

    private static string GetMembershipStatus(bool isActive, DateTime startsAt, DateTime? expiresAt, DateTime now)
    {
        if (!isActive) return "cancelled";
        if (startsAt > now) return "scheduled";
        if (expiresAt.HasValue && expiresAt.Value < now) return "expired";
        return "active";
    }
}
