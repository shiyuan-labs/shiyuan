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
    private static void MapAdminConfigurationApi(RouteGroupBuilder admin)
    {
        admin.MapGet("/site-settings", async (AppDbContext db) =>
            Results.Ok(ToSiteSettingsDto(await GetSiteSettingsAsync(db))));

        admin.MapGet("/login-security", async (HttpContext context, AppDbContext db) =>
            Results.Ok(await BuildLoginSecurityPayloadAsync(db, context)));

        // Keeps the admin shell's menu permissions current for sessions that
        // were issued before a new permission was added.
        admin.MapGet("/session", async (HttpContext context, AppDbContext db) =>
        {
            var user = await db.Users.AsNoTracking()
                .FirstOrDefaultAsync(item => item.Id == context.User.GetUserId());
            if (user is null || user.DisabledAt.HasValue)
            {
                return Results.Unauthorized();
            }

            var adminRole = await FindAdminRoleAsync(db, user.AdminRoleId);
            return Results.Ok(new
            {
                user.Id,
                user.Name,
                user.Email,
                user.Role,
                adminRoleId = user.AdminRoleId,
                adminRoleName = adminRole?.Name,
                menuPermissions = GetMenuPermissions(adminRole)
            });
        });

        admin.MapPut("/login-security", async (
            AdminUpdateLoginSecurityRequest request,
            HttpContext context,
            AppDbContext db,
            ICacheService cache) =>
        {
            if (request.MaxFailedAttempts < 1 || request.MaxFailedAttempts > 10)
                return Results.BadRequest(new { message = "失败阈值必须在 1 到 10 之间" });
            if (request.LockoutMinutes < 1 || request.LockoutMinutes > 1440)
                return Results.BadRequest(new { message = "锁定时长必须在 1 到 1440 分钟之间" });
            if (!request.RequireAdminTwoFactor)
                return Results.BadRequest(new { message = "管理员邮箱二次验证为强制安全项，不能关闭" });

            var settings = await GetLoginSecuritySettingsAsync(db);
            var nextEnabled = request.AdminIpAllowlistEnabled ?? settings.AdminIpAllowlistEnabled;
            var nextCidrs = request.AdminIpAllowlistCidrs is null
                ? settings.AdminIpAllowlistCidrs
                : AdminIpAllowlistPolicy.Normalize(request.AdminIpAllowlistCidrs);
            var ipChanged = nextEnabled != settings.AdminIpAllowlistEnabled
                || !string.Equals(nextCidrs, settings.AdminIpAllowlistCidrs, StringComparison.Ordinal);
            if (ipChanged)
            {
                if (!await IsCurrentUserSuperAdminAsync(db, context))
                {
                    return Results.Json(new { message = "仅超级管理员可以配置后台 IP 白名单" }, statusCode: StatusCodes.Status403Forbidden);
                }

                var validation = AdminIpAllowlistPolicy.Validate(nextCidrs, nextEnabled);
                if (validation is not null)
                {
                    return Results.BadRequest(new { message = validation });
                }

                if (nextEnabled
                    && !AdminIpAllowlistPolicy.IsAllowed(
                        context.Connection.RemoteIpAddress?.ToString(),
                        nextCidrs))
                {
                    return Results.BadRequest(new { message = "新白名单不包含当前 IP，保存后会导致无法访问后台；请先加入当前 IP 或使用紧急关闭开关" });
                }
            }

            settings.RequireAdminTwoFactor = true;
            settings.MaxFailedAttempts = request.MaxFailedAttempts;
            settings.LockoutMinutes = request.LockoutMinutes;
            settings.AdminIpAllowlistEnabled = nextEnabled;
            settings.AdminIpAllowlistCidrs = nextCidrs;
            if (ipChanged)
            {
                settings.AdminIpAllowlistUpdatedAt = DateTime.UtcNow;
            }
            settings.UpdatedAt = DateTime.UtcNow;
            await db.SaveChangesAsync();
            cache.Remove("security:admin-ip-allowlist");
            await WriteAuditLogAsync(db, context, "LoginSecurityUpdated", "LoginSecuritySettings", settings.Id.ToString(), $"更新登录安全配置：管理员二次验证={settings.RequireAdminTwoFactor}，失败阈值={settings.MaxFailedAttempts}，锁定分钟={settings.LockoutMinutes}，IP白名单={settings.AdminIpAllowlistEnabled}，CIDR={settings.AdminIpAllowlistCidrs.Replace("\n", ", ")}");
            return Results.Ok(await BuildLoginSecurityPayloadAsync(db, context));
        });

        admin.MapPut("/site-settings", async (AdminUpdateSiteSettingsRequest request, HttpContext context, AppDbContext db) =>
        {
            var validation = ValidateSiteSettingsRequest(request);
            if (!validation.Success) return Results.BadRequest(new { message = validation.ErrorMessage });

            var settings = await GetSiteSettingsAsync(db);
            ApplySiteSettings(settings, request);
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "SiteSettingsUpdated", "SiteSettings", settings.Id.ToString(), $"更新站点配置：{settings.SiteTitle}");
            return Results.Ok(ToSiteSettingsDto(settings));
        });

    }
}
