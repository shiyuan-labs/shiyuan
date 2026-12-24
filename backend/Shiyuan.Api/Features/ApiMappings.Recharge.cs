using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Contracts;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Infrastructure;
using Shiyuan.Api.Platform.Moderation;
using Shiyuan.Api.Platform.Orders;
using Shiyuan.Api.Platform.Recharge;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static readonly JsonSerializerOptions RechargeJsonOptions = new(JsonSerializerDefaults.Web);

    private static void MapRechargeApi(RouteGroupBuilder api)
    {
        api.MapGet("/recharge/packages", async (AppDbContext db, CancellationToken cancellationToken) =>
        {
            var enabled = await HasActiveExternalPaymentChannelAsync(db, cancellationToken);
            var packages = await db.RechargePackages.AsNoTracking()
                .Where(x => x.IsActive)
                .OrderBy(x => x.SortOrder).ThenByDescending(x => x.CreatedAt)
                .ToListAsync(cancellationToken);

            var resourceIds = packages
                .SelectMany(package => ParseRechargeBonusResourceIds(package.BonusResourceIds))
                .Distinct()
                .ToArray();
            var resources = await db.Resources.AsNoTracking()
                .Where(x => resourceIds.Contains(x.Id))
                .Select(x => new { x.Id, x.Title, x.Slug })
                .ToDictionaryAsync(x => x.Id, cancellationToken);

            var planIds = packages
                .Where(package => package.BonusMembershipPlanId.HasValue)
                .Select(package => package.BonusMembershipPlanId!.Value)
                .Distinct()
                .ToArray();
            var plans = await db.MembershipPlans.AsNoTracking()
                .Where(x => planIds.Contains(x.Id))
                .Select(x => new { x.Id, x.Name, x.DurationDays, x.IsLifetime })
                .ToDictionaryAsync(x => x.Id, cancellationToken);

            return Results.Ok(new
            {
                enabled,
                message = enabled ? string.Empty : "充值通道维护中，暂时无法充值",
                starsPerCny = StarCurrency.StarsPerCny,
                packages = packages.Select(package =>
                {
                    var bonusResources = ParseRechargeBonusResourceIds(package.BonusResourceIds)
                        .Where(resources.ContainsKey)
                        .Select(id => resources[id])
                        .ToArray();
                    plans.TryGetValue(package.BonusMembershipPlanId ?? 0, out var plan);
                    return new
                    {
                        package.Id,
                        package.Name,
                        package.Description,
                        package.Badge,
                        package.PayAmountCny,
                        baseStars = package.PayAmountCny,
                        package.BonusStars,
                        totalStars = package.PayAmountCny + package.BonusStars,
                        bonusResources,
                        bonusMembership = plan is null ? null : new
                        {
                            planId = plan.Id,
                            plan.Name,
                            days = package.BonusMembershipDays > 0 ? package.BonusMembershipDays : plan.DurationDays,
                            plan.IsLifetime
                        },
                        package.SortOrder
                    };
                })
            });
        });

        api.MapPost("/recharge/orders", [Authorize] async (
            CreateRechargeOrderRequest request,
            HttpContext context,
            AppDbContext db,
            IOrderLock orderLock,
            CancellationToken cancellationToken) =>
        {
            if (!await HasActiveExternalPaymentChannelAsync(db, cancellationToken))
                return Results.BadRequest(new { message = "充值通道维护中，暂时无法充值" });

            var userId = context.User.GetUserId();
            if (await AccountStatusService.IsBannedAsync(db, userId, cancellationToken))
                return Results.BadRequest(new { message = "账号封禁期间不能充值" });

            var package = await db.RechargePackages.AsNoTracking()
                .FirstOrDefaultAsync(x => x.Id == request.PackageId && x.IsActive, cancellationToken);
            if (package is null) return Results.NotFound();

            await using var guard = await orderLock.AcquireAsync($"user:{userId}:payment", cancellationToken);
            var now = DateTime.UtcNow;
            var snapshot = new RechargeSnapshot(
                package.Id,
                package.Name,
                package.PayAmountCny,
                package.BonusStars,
                ParseRechargeBonusResourceIds(package.BonusResourceIds),
                package.BonusMembershipPlanId,
                package.BonusMembershipDays);
            var order = new Order
            {
                OrderNo = NewRechargeOrderNo(now),
                UserId = userId,
                Type = OrderType.Recharge,
                Status = OrderStatus.Pending,
                OriginalAmount = package.PayAmountCny,
                PayableAmount = package.PayAmountCny,
                Title = $"星币充值：{package.Name}",
                RechargePackageId = package.Id,
                RechargeSnapshot = JsonSerializer.Serialize(snapshot, RechargeJsonOptions),
                CreatedAt = now
            };
            db.Orders.Add(order);
            await db.SaveChangesAsync(cancellationToken);

            return Results.Ok(new
            {
                order.OrderNo,
                type = OrderType.Recharge.ToString(),
                order.Title,
                order.PayableAmount,
                order.CreatedAt,
                expiresAt = OrderLifecycle.GetExpiresAt(order)
            });
        });
    }

    private static async Task<bool> HasActiveExternalPaymentChannelAsync(
        AppDbContext db,
        CancellationToken cancellationToken = default)
        => await db.PaymentChannels.AnyAsync(
            // The wallet channel is seeded with Provider = "Wallet"; compare
            // case-insensitively so it never counts as an external channel.
            x => x.IsActive && x.Provider.ToLower() != "wallet",
            cancellationToken);

    private static int[] ParseRechargeBonusResourceIds(string value)
        => value.Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(x => int.TryParse(x, out var id) ? id : 0)
            .Where(x => x > 0)
            .Distinct()
            .ToArray();

    private static string NewRechargeOrderNo(DateTime now)
        => $"RC{now:yyyyMMddHHmmssfff}{Guid.NewGuid().ToString("N")[..4].ToUpperInvariant()}";
}
