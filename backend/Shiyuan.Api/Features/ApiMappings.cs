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
    public static void MapShiyuanApi(this WebApplication app)
    {
        var api = app.MapGroup("/api");
        var auth = api.MapGroup("/auth");
        var account = api.MapGroup("/account").RequireAuthorization();
        var admin = api.MapGroup("/admin").RequireAuthorization(policy => policy
            .RequireRole(nameof(UserRole.Admin))
            .RequireClaim("admin_portal", "true"));

        api.RequireRateLimiting("api");
        auth.RequireRateLimiting("auth");

        MapAuthAndPublicApi(auth, api);
        MapAccountApi(account);
        MapAccountGrowthApi(account);
        MapAccountCouponsApi(account);
        MapAccountUnbanApi(account);
        MapAdminApi(admin);
        MapPublicPageConfigEndpoints(api);
    }
}
