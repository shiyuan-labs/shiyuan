using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Contracts;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Infrastructure;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static void MapAdminRechargePackagesApi(RouteGroupBuilder admin)
    {
        admin.MapGet("/recharge-packages", async (AppDbContext db) =>
        {
            var packages = await db.RechargePackages.AsNoTracking()
                .OrderBy(x => x.SortOrder).ThenByDescending(x => x.CreatedAt)
                .ToListAsync();
            return Results.Ok(packages.Select(ToAdminRechargePackageDto));
        });

        admin.MapPost("/recharge-packages", async (
            AdminUpsertRechargePackageRequest request,
            HttpContext context,
            AppDbContext db) =>
        {
            var validation = await ValidateRechargePackageAsync(db, request);
            if (validation is not null) return Results.BadRequest(new { message = validation });

            var now = DateTime.UtcNow;
            var package = new RechargePackage { CreatedAt = now, UpdatedAt = now };
            ApplyRechargePackage(package, request);
            db.RechargePackages.Add(package);
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(
                db, context, "RechargePackageCreated", "RechargePackage", package.Id.ToString(),
                $"创建充值套餐：{package.Name}，支付 {package.PayAmountCny:F2} 元，赠送 {package.BonusStars:F2} 星币");
            return Results.Ok(ToAdminRechargePackageDto(package));
        });

        admin.MapPut("/recharge-packages/{id:int}", async (
            int id,
            AdminUpsertRechargePackageRequest request,
            HttpContext context,
            AppDbContext db) =>
        {
            var package = await db.RechargePackages.FindAsync(id);
            if (package is null) return Results.NotFound();
            var validation = await ValidateRechargePackageAsync(db, request);
            if (validation is not null) return Results.BadRequest(new { message = validation });

            var before = $"{package.Name} / {package.PayAmountCny:F2} 元 / 赠送 {package.BonusStars:F2} 星币 / active={package.IsActive}";
            ApplyRechargePackage(package, request);
            package.UpdatedAt = DateTime.UtcNow;
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(
                db, context, "RechargePackageUpdated", "RechargePackage", package.Id.ToString(),
                $"更新充值套餐；之前：{before}；之后：{package.Name} / {package.PayAmountCny:F2} 元 / 赠送 {package.BonusStars:F2} 星币 / active={package.IsActive}");
            return Results.Ok(ToAdminRechargePackageDto(package));
        });

        admin.MapDelete("/recharge-packages/{id:int}", async (
            int id,
            HttpContext context,
            AppDbContext db) =>
        {
            var package = await db.RechargePackages.FindAsync(id);
            if (package is null) return Results.NotFound();
            var name = package.Name;
            db.RechargePackages.Remove(package);
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(
                db, context, "RechargePackageDeleted", "RechargePackage", id.ToString(),
                $"删除充值套餐：{name}");
            return Results.Ok(new { deleted = true });
        });
    }

    private static object ToAdminRechargePackageDto(RechargePackage package) => new
    {
        package.Id,
        package.Name,
        package.Description,
        package.Badge,
        package.PayAmountCny,
        baseStars = package.PayAmountCny,
        package.BonusStars,
        totalStars = package.PayAmountCny + package.BonusStars,
        bonusResourceIds = ParseRechargeBonusResourceIds(package.BonusResourceIds),
        package.BonusMembershipPlanId,
        package.BonusMembershipDays,
        package.SortOrder,
        package.IsActive,
        package.CreatedAt,
        package.UpdatedAt
    };

    private static async Task<string?> ValidateRechargePackageAsync(
        AppDbContext db,
        AdminUpsertRechargePackageRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Name)) return "请填写套餐名称";
        if (request.Name.Trim().Length > 120) return "套餐名称不能超过 120 个字符";
        if (request.PayAmountCny <= 0m) return "支付金额必须大于 0";
        if (request.BonusStars < 0m) return "赠送星币不能为负数";
        if (request.BonusMembershipDays < 0) return "赠送会员天数不能为负数";

        var resourceIds = ParseRechargeBonusResourceIds(request.BonusResourceIds ?? string.Empty);
        if (resourceIds.Length > 0)
        {
            var existing = await db.Resources.CountAsync(x => resourceIds.Contains(x.Id));
            if (existing != resourceIds.Length) return "赠送资源中包含不存在的资源";
        }

        if (request.BonusMembershipPlanId.HasValue)
        {
            var planExists = await db.MembershipPlans.AnyAsync(x => x.Id == request.BonusMembershipPlanId.Value);
            if (!planExists) return "赠送会员套餐不存在";
        }

        return null;
    }

    private static void ApplyRechargePackage(RechargePackage package, AdminUpsertRechargePackageRequest request)
    {
        package.Name = request.Name.Trim();
        package.Description = request.Description?.Trim() ?? string.Empty;
        package.Badge = request.Badge?.Trim() ?? string.Empty;
        package.PayAmountCny = decimal.Round(request.PayAmountCny, 2, MidpointRounding.AwayFromZero);
        package.BonusStars = decimal.Round(request.BonusStars, 2, MidpointRounding.AwayFromZero);
        package.BonusResourceIds = string.Join(',',
            ParseRechargeBonusResourceIds(request.BonusResourceIds ?? string.Empty));
        package.BonusMembershipPlanId = request.BonusMembershipPlanId;
        package.BonusMembershipDays = request.BonusMembershipDays;
        package.SortOrder = request.SortOrder;
        package.IsActive = request.IsActive;
    }
}
