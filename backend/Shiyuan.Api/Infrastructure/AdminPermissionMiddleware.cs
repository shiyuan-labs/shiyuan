using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Data;

namespace Shiyuan.Api.Infrastructure;

/// <summary>
/// Enforces admin action permissions in addition to the Admin role check.
/// Permissions are issued as admin_permission claims at login.
/// </summary>
public sealed class AdminPermissionMiddleware(RequestDelegate next)
{
    public async Task InvokeAsync(HttpContext context)
    {
        if (context.Request.Path.StartsWithSegments("/api/admin") && context.User.IsAdmin())
        {
            var segment = context.Request.Path.Value?
                .Trim('/')
                .Split('/', StringSplitOptions.RemoveEmptyEntries)
                .Skip(2)
                .FirstOrDefault()?.ToLowerInvariant() ?? "dashboard";
            var permissions = context.User.FindAll("admin_permission")
                .Select(claim => claim.Value)
                .ToHashSet(StringComparer.OrdinalIgnoreCase);

            if (segment == "home-carousel"
                && await HasPermissionAsync(context, "banners", permissions))
            {
                await next(context);
                return;
            }

            var required = ResolvePermission(context.Request.Path);
            if (!await HasPermissionAsync(context, required, permissions))
            {
                context.Response.StatusCode = StatusCodes.Status403Forbidden;
                await context.Response.WriteAsJsonAsync(new { message = "没有该后台操作的权限" });
                return;
            }
        }

        await next(context);
    }

    private static string ResolvePermission(PathString path)
    {
        var segment = path.Value?
            .Trim('/')
            .Split('/', StringSplitOptions.RemoveEmptyEntries)
            .Skip(2)
            .FirstOrDefault()?.ToLowerInvariant() ?? "dashboard";

        return segment switch
        {
            "dashboard" => "admin.access",
            "articles" or "blog" => "blog",
            "media-assets" => "assets",
            "payment-channels" => "payment",
            "questions" or "qa" => "qa",
            "comments" => "comments",
            "avatar-reviews" or "unban-appeals" => "moderation",
            "membership-plans" => "membership",
            "site-settings" => "seo",
            "reconciliation" or "finance-report" or "wallet-transactions" or "payment-attempts" => "financeReports",
            "audit-logs" or "risk-events" => "auditRisk",
            "operations" or "operations-center" => "operationsCenter",
            "outbox" => "operationsCenter",
            "departments" => "organizations",
            "page-config" => "admin.access",
            "page-configs" => "seo",
            "delivery-grants" or "delivery-open-logs" => "orders",
            "membership-subscriptions" => "membership",
            "admin-roles" => "adminRoles",
            "login-security" => "loginSecurity",
            "email-relays" => "emailRelays",
            "session" => "admin.access",
            _ => segment
        };
    }

    private static bool HasAlias(HashSet<string> permissions, string required) => required switch
    {
        "blog" => permissions.Contains("articles"),
        "assets" => permissions.Contains("mediaAssets"),
        "payment" => permissions.Contains("paymentChannels"),
        "qa" => permissions.Contains("questions"),
        "membership" => permissions.Contains("membershipPlans"),
        _ => false
    };

    /// <summary>
    /// Tokens issued before a new permission was added do not carry its claim.
    /// Fall back to the current database role so existing admin sessions start
    /// working without forcing a re-login, while still honoring role changes.
    /// </summary>
    private static async Task<bool> HasPermissionAsync(
        HttpContext context,
        string required,
        HashSet<string> permissions)
    {
        if (permissions.Contains(required) || HasAlias(permissions, required))
        {
            return true;
        }

        var userId = context.User.GetUserId();
        if (userId <= 0)
        {
            return false;
        }

        var db = context.RequestServices.GetRequiredService<AppDbContext>();
        var adminRoleId = await db.Users.AsNoTracking()
            .Where(user => user.Id == userId && user.DisabledAt == null)
            .Select(user => user.AdminRoleId)
            .FirstOrDefaultAsync();
        if (!adminRoleId.HasValue)
        {
            return false;
        }

        var role = await db.AdminRoles.AsNoTracking()
            .FirstOrDefaultAsync(item => item.Id == adminRoleId.Value);
        if (role is null || !role.IsActive)
        {
            return false;
        }

        if (role.IsSuperAdmin)
        {
            return true;
        }

        var rolePermissions = role.MenuPermissions
            .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .ToHashSet(StringComparer.OrdinalIgnoreCase);
        return rolePermissions.Contains(required) || HasAlias(rolePermissions, required);
    }
}
