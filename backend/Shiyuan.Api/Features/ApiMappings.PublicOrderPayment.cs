using System.Globalization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using System.Text;
using Shiyuan.Api.Contracts;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Infrastructure;
using Shiyuan.Api.Platform.Growth;
using Shiyuan.Api.Platform.Notifications;
using Shiyuan.Api.Platform.Moderation;
using Shiyuan.Api.Platform.Orders;
using Shiyuan.Api.Platform.Outbox;
using Shiyuan.Api.Platform.Payments;
using Shiyuan.Api.Platform.Membership;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static void MapPublicOrderPaymentApi(RouteGroupBuilder api)
    {
        api.MapPost("/orders/resource", [Authorize] async (CreateOrderRequest request, HttpContext context, AppDbContext db, IOrderLock orderLock, IConfiguration configuration) =>
        {
            var userId = context.User.GetUserId();
            if (await AccountStatusService.IsBannedAsync(db, userId, context.RequestAborted))
                return Results.BadRequest(new { message = "账号封禁期间不能购买资源" });
            var clientRequestId = NormalizeClientRequestId(request.ClientRequestId);
            await using var orderGuard = await orderLock.AcquireAsync($"user:{userId}:order-create", context.RequestAborted);
            if (clientRequestId is not null)
            {
                var existingOrder = await FindOrderByClientRequestIdAsync(db, userId, clientRequestId);
                if (existingOrder is not null) return Results.Ok(ToOrderResponse(existingOrder));
            }

            var pendingLimit = await EnforcePendingOrderCapAsync(db, userId, configuration, context.RequestAborted);
            if (pendingLimit is not null) return pendingLimit;

            var resource = await db.Resources.FindAsync(request.ResourceId);
            if (resource is null) return Results.NotFound();
            if (!resource.IsActive) return Results.BadRequest(new { message = "该资源已下架" });
            if (resource.PublishedAt > DateTime.UtcNow) return Results.BadRequest(new { message = "该资源尚未上架" });
            if (await HasPurchasedResourceAsync(db, userId, resource.Id)) return Results.BadRequest(new { message = "该资源已购买或已领取" });
            if (GetInventoryAvailable(resource) <= 0) return Results.BadRequest(new { message = "当前资源库存不足，请联系管理员补充交付库存" });

            var vip = await GetActiveVipAsync(db, userId);
            var isVipClaim = IsVipFree(resource, vip);
            var basePayable = isVipClaim ? 0m : CalculatePriceForVip(resource, vip);
            var couponResult = isVipClaim
                ? (Success: true, PayableAmount: 0m, CouponDiscountAmount: 0m, CouponCode: string.Empty, UserCouponId: (int?)null, ErrorMessage: (string?)null)
                : await ValidateAndApplyCouponAsync(db, request.CouponCode, OrderType.Resource, basePayable, userId, new[] { resource }, context.RequestAborted);
            if (!couponResult.Success) return Results.BadRequest(new { message = couponResult.ErrorMessage });
            if (couponResult.PayableAmount < 0m) return Results.BadRequest(new { message = "订单金额无效" });
            await OrderLifecycle.CancelExpiredAsync(db, userId);
            var existingPending = await db.Orders.Include(x => x.Items)
                .Where(x => x.UserId == userId && x.Status == OrderStatus.Pending && x.Type == OrderType.Resource)
                .Where(x => x.Items.Count == 1 && x.Items.Any(i => i.ResourceItemId == resource.Id))
                .OrderByDescending(x => x.CreatedAt)
                .FirstOrDefaultAsync();
            if (existingPending is not null)
            {
                if (existingPending.PayableAmount == couponResult.PayableAmount
                    && string.Equals(existingPending.CouponCode, couponResult.CouponCode, StringComparison.OrdinalIgnoreCase))
                {
                    return Results.Ok(new { existingPending.OrderNo, existingPending.PayableAmount, existingPending.DiscountAmount, existingPending.CouponCode, existingPending.Status, existingPending.Title });
                }

                existingPending.Status = OrderStatus.Cancelled;
                await db.SaveChangesAsync();
            }

            if (isVipClaim)
            {
                var usage = await VipClaimQuota.GetUsageAsync(db, userId, DateTime.UtcNow, context.RequestAborted);
                var quotaError = VipClaimQuota.Validate(1, usage);
                if (quotaError is not null)
                    return Results.BadRequest(new { message = quotaError, vipClaimQuota = ToVipClaimQuotaDto(usage) });
            }

            var order = new Order
            {
                OrderNo = $"R{DateTime.UtcNow:yyyyMMddHHmmssfff}{Random.Shared.Next(100, 999)}",
                ClientRequestId = clientRequestId,
                UserId = userId,
                Type = OrderType.Resource,
                Title = isVipClaim ? $"会员领取：{resource.Title}" : resource.Title,
                OriginalAmount = resource.Price,
                DiscountAmount = resource.Price - couponResult.PayableAmount,
                CouponDiscountAmount = couponResult.CouponDiscountAmount,
                PayableAmount = couponResult.PayableAmount,
                VipFreeResourceCount = isVipClaim ? 1 : 0,
                CouponCode = couponResult.CouponCode,
                UserCouponId = couponResult.UserCouponId,
                Items = [new OrderItem { ResourceItemId = resource.Id, SnapshotTitle = resource.Title, Price = couponResult.PayableAmount }]
            };
            ApplyOrderClientMeta(order, context, request.DeviceModel, request.DeviceFingerprint, request.Location, request.LocationConsent);
            db.Orders.Add(order);
            try
            {
                await db.SaveChangesAsync();
            }
            catch (DbUpdateException) when (clientRequestId is not null)
            {
                db.ChangeTracker.Clear();
                var existingOrder = await FindOrderByClientRequestIdAsync(db, userId, clientRequestId);
                if (existingOrder is not null) return Results.Ok(ToOrderResponse(existingOrder));
                throw;
            }

            return Results.Ok(ToOrderResponse(order));
        });

        api.MapPost("/orders/membership", [Authorize] async (CreateMembershipOrderRequest request, HttpContext context, AppDbContext db, IOrderLock orderLock, IConfiguration configuration) =>
        {
            var userId = context.User.GetUserId();
            if (await AccountStatusService.IsBannedAsync(db, userId, context.RequestAborted))
                return Results.BadRequest(new { message = "账号封禁期间不能购买资源" });
            var clientRequestId = NormalizeClientRequestId(request.ClientRequestId);
            await using var orderGuard = await orderLock.AcquireAsync($"user:{userId}:order-create", context.RequestAborted);
            if (clientRequestId is not null)
            {
                var existingOrder = await FindOrderByClientRequestIdAsync(db, userId, clientRequestId);
                if (existingOrder is not null) return Results.Ok(ToOrderResponse(existingOrder));
            }

            var pendingLimit = await EnforcePendingOrderCapAsync(db, userId, configuration, context.RequestAborted);
            if (pendingLimit is not null) return pendingLimit;

            var plan = await db.MembershipPlans.FindAsync(request.PlanId);
            if (plan is null) return Results.NotFound();
            var activeVip = await GetActiveVipAsync(db, userId);
            if (activeVip?.plan.IsLifetime == true)
                return Results.BadRequest(new { message = "当前账号已开通终身会员，无需重复购买" });

            var couponResult = await ValidateAndApplyCouponAsync(db, request.CouponCode, OrderType.Membership, plan.Price, userId, Array.Empty<ResourceItem>(), context.RequestAborted);
            if (!couponResult.Success) return Results.BadRequest(new { message = couponResult.ErrorMessage });
            if (couponResult.PayableAmount < 0m) return Results.BadRequest(new { message = "订单金额无效" });
            await OrderLifecycle.CancelExpiredAsync(db, userId);
            var existingPendingMembership = await db.Orders.Include(x => x.Items)
                .Where(x => x.UserId == userId && x.Status == OrderStatus.Pending && x.Type == OrderType.Membership)
                .OrderByDescending(x => x.CreatedAt)
                .ToListAsync();
            foreach (var pending in existingPendingMembership)
            {
                var pendingPlanId = pending.Items.FirstOrDefault()?.MembershipPlanId;
                if (pendingPlanId == plan.Id
                    && pending.PayableAmount == couponResult.PayableAmount
                    && string.Equals(pending.CouponCode, couponResult.CouponCode, StringComparison.OrdinalIgnoreCase))
                {
                    return Results.Ok(new { pending.OrderNo, pending.PayableAmount, pending.DiscountAmount, pending.CouponCode, pending.Status, pending.Title });
                }

                pending.Status = OrderStatus.Cancelled;
            }
            if (existingPendingMembership.Count > 0) await db.SaveChangesAsync();

            var order = new Order
            {
                OrderNo = $"M{DateTime.UtcNow:yyyyMMddHHmmssfff}{Random.Shared.Next(100, 999)}",
                ClientRequestId = clientRequestId,
                UserId = userId,
                Type = OrderType.Membership,
                Title = plan.Name,
                OriginalAmount = plan.Price,
                DiscountAmount = plan.Price - couponResult.PayableAmount,
                CouponDiscountAmount = couponResult.CouponDiscountAmount,
                PayableAmount = couponResult.PayableAmount,
                CouponCode = couponResult.CouponCode,
                UserCouponId = couponResult.UserCouponId,
                Items = [new OrderItem { MembershipPlanId = plan.Id, SnapshotTitle = plan.Name, Price = couponResult.PayableAmount }]
            };
            ApplyOrderClientMeta(order, context, request.DeviceModel, request.DeviceFingerprint, request.Location, request.LocationConsent);
            db.Orders.Add(order);
            try
            {
                await db.SaveChangesAsync();
            }
            catch (DbUpdateException) when (clientRequestId is not null)
            {
                db.ChangeTracker.Clear();
                var existingOrder = await FindOrderByClientRequestIdAsync(db, userId, clientRequestId);
                if (existingOrder is not null) return Results.Ok(ToOrderResponse(existingOrder));
                throw;
            }

            return Results.Ok(ToOrderResponse(order));
        });

        api.MapPost("/orders/bundles", [Authorize] async (CreateBundleOrderRequest request, HttpContext context, AppDbContext db, IOrderLock orderLock, IConfiguration configuration) =>
        {
            var userId = context.User.GetUserId();
            if (await AccountStatusService.IsBannedAsync(db, userId, context.RequestAborted))
                return Results.BadRequest(new { message = "账号封禁期间不能购买资源" });
            var clientRequestId = NormalizeClientRequestId(request.ClientRequestId);
            await using var orderGuard = await orderLock.AcquireAsync($"user:{userId}:order-create", context.RequestAborted);
            if (clientRequestId is not null)
            {
                var existingOrder = await FindOrderByClientRequestIdAsync(db, userId, clientRequestId);
                if (existingOrder is not null) return Results.Ok(ToOrderResponse(existingOrder));
            }

            var pendingLimit = await EnforcePendingOrderCapAsync(db, userId, configuration, context.RequestAborted);
            if (pendingLimit is not null) return pendingLimit;

            var bundle = await db.ResourceBundles.FirstOrDefaultAsync(x => x.Id == request.BundleId && x.IsActive);
            if (bundle is null) return Results.NotFound();

            var quote = await GetBundleQuoteAsync(db, userId, bundle);
            if (quote.Resources.Count == 0) return Results.BadRequest(new { message = "当前组合包未配置可交付资源" });
            if (quote.RemainingResources.Count == 0) return Results.BadRequest(new { message = "当前组合包内资源已全部解锁，无需重复购买" });
            if (quote.RemainingResources.Any(x => GetInventoryAvailable(x) <= 0)) return Results.BadRequest(new { message = "组合包中存在库存不足资源，请联系管理员补充库存" });

            var basePayable = quote.RemainingPrice;
            var couponResult = await ValidateAndApplyCouponAsync(db, request.CouponCode, OrderType.Resource, basePayable, userId, quote.RemainingResources, context.RequestAborted);
            if (!couponResult.Success) return Results.BadRequest(new { message = couponResult.ErrorMessage });
            if (couponResult.PayableAmount < 0m) return Results.BadRequest(new { message = "订单金额无效" });
            var chargeableIds = quote.ChargeableResources.Select(x => x.Id).ToHashSet();
            var chargeableCount = quote.ChargeableResources.Count;
            var lastChargeableId = quote.ChargeableResources.LastOrDefault()?.Id;
            var itemPrice = chargeableCount == 0 ? 0 : decimal.Round(couponResult.PayableAmount / chargeableCount, 2);
            var freeClaimCount = chargeableCount == 0 && quote.HasVipFreeDeduction ? quote.VipFreeIds.Count : 0;

            await OrderLifecycle.CancelExpiredAsync(db, userId);
            var remainingResourceIds = quote.RemainingResources.Select(x => x.Id).OrderBy(x => x).ToArray();
            var allBundleResourceIds = quote.Resources.Select(x => x.Id).ToHashSet();
            var pendingResourceOrders = await db.Orders.Include(x => x.Items)
                .Where(x => x.UserId == userId && x.Status == OrderStatus.Pending && x.Type == OrderType.Resource)
                .OrderByDescending(x => x.CreatedAt)
                .ToListAsync();
            foreach (var pending in pendingResourceOrders)
            {
                var pendingIds = pending.Items.Where(x => x.ResourceItemId.HasValue).Select(x => x.ResourceItemId!.Value).OrderBy(x => x).ToArray();
                var sameRemainingBundle = pendingIds.SequenceEqual(remainingResourceIds);
                var oldBundlePending = pendingIds.Length > 1 && pendingIds.All(allBundleResourceIds.Contains);
                if (sameRemainingBundle
                    && pending.PayableAmount == couponResult.PayableAmount
                    && string.Equals(pending.CouponCode, couponResult.CouponCode, StringComparison.OrdinalIgnoreCase))
                {
                    return Results.Ok(new { pending.OrderNo, pending.PayableAmount, pending.DiscountAmount, pending.CouponCode, pending.Status, pending.Title });
                }

                if (sameRemainingBundle || oldBundlePending) pending.Status = OrderStatus.Cancelled;
            }
            if (pendingResourceOrders.Any(x => x.Status == OrderStatus.Cancelled)) await db.SaveChangesAsync();

            if (freeClaimCount > 0)
            {
                var usage = await VipClaimQuota.GetUsageAsync(db, userId, DateTime.UtcNow, context.RequestAborted);
                var quotaError = VipClaimQuota.Validate(freeClaimCount, usage);
                if (quotaError is not null)
                    return Results.BadRequest(new { message = quotaError, vipClaimQuota = ToVipClaimQuotaDto(usage) });
            }

            var order = new Order
            {
                OrderNo = $"B{DateTime.UtcNow:yyyyMMddHHmmssfff}{Random.Shared.Next(100, 999)}",
                ClientRequestId = clientRequestId,
                UserId = userId,
                Type = OrderType.Resource,
                Title = chargeableCount == 0 && quote.HasVipFreeDeduction
                    ? $"会员领取：{bundle.Title}"
                    : quote.HasPurchasedResource
                        ? $"{bundle.Title}（补差价）"
                        : quote.HasVipFreeDeduction
                            ? $"{bundle.Title}（会员抵扣）"
                            : bundle.Title,
                OriginalAmount = quote.RegularRemainingPrice,
                DiscountAmount = quote.RegularRemainingPrice - couponResult.PayableAmount,
                CouponDiscountAmount = couponResult.CouponDiscountAmount,
                PayableAmount = couponResult.PayableAmount,
                VipFreeResourceCount = freeClaimCount,
                CouponCode = couponResult.CouponCode,
                UserCouponId = couponResult.UserCouponId,
                Items = quote.RemainingResources.Select(resource => new OrderItem
                {
                    ResourceItemId = resource.Id,
                    SnapshotTitle = resource.Title,
                    Price = !chargeableIds.Contains(resource.Id)
                        ? 0m
                        : resource.Id == lastChargeableId
                            ? couponResult.PayableAmount - itemPrice * (chargeableCount - 1)
                            : itemPrice,
                }).ToList()
            };
            ApplyOrderClientMeta(order, context, request.DeviceModel, request.DeviceFingerprint, request.Location, request.LocationConsent);
            db.Orders.Add(order);
            try
            {
                await db.SaveChangesAsync();
            }
            catch (DbUpdateException) when (clientRequestId is not null)
            {
                db.ChangeTracker.Clear();
                var existingOrder = await FindOrderByClientRequestIdAsync(db, userId, clientRequestId);
                if (existingOrder is not null) return Results.Ok(ToOrderResponse(existingOrder));
                throw;
            }

            return Results.Ok(ToOrderResponse(order));
        });

        api.MapGet("/orders/{orderNo}", [Authorize] async (string orderNo, HttpContext context, AppDbContext db) =>
        {
            var userId = context.User.GetUserId();
            var order = await db.Orders
                .AsNoTracking()
                .FirstOrDefaultAsync(x => x.OrderNo == orderNo && x.UserId == userId, context.RequestAborted);
            if (order is null) return Results.NotFound();

            var wallet = await db.Users.AsNoTracking()
                .Where(x => x.Id == userId)
                .Select(x => new { x.WalletBalance, x.CheckInCoinBalance })
                .SingleAsync(context.RequestAborted);

            return Results.Ok(new
            {
                order.OrderNo,
                order.Title,
                order.Type,
                order.Status,
                order.PayableAmount,
                order.CheckInCoinUsed,
                order.CreatedAt,
                order.PaidAt,
                balance = wallet.WalletBalance,
                checkInCoinBalance = wallet.CheckInCoinBalance
            });
        });

        api.MapPost("/orders/{orderNo}/location", [Authorize] async (string orderNo, UpdateOrderLocationRequest request, HttpContext context, AppDbContext db) =>
        {
            var userId = context.User.GetUserId();
            if (!request.LocationConsent)
                return Results.Ok(new { updated = false, message = "未授权位置信息" });
            if (!TryNormalizeOrderLocation(request.Location, out var normalizedLocation))
                return Results.BadRequest(new { message = "位置坐标格式无效" });

            var order = await db.Orders.FirstOrDefaultAsync(x => x.OrderNo == orderNo && x.UserId == userId, context.RequestAborted);
            if (order is null) return Results.NotFound();
            if (order.CreatedAt < DateTime.UtcNow.AddHours(-24))
                return Results.BadRequest(new { message = "订单已超过可更新位置的时间窗口" });
            if (!string.IsNullOrWhiteSpace(order.Location))
                return Results.Ok(new { updated = false, location = order.Location });

            order.Location = normalizedLocation;
            order.LocationConsent = true;
            await db.SaveChangesAsync(context.RequestAborted);
            return Results.Ok(new { updated = true, location = order.Location });
        });

        api.MapPost("/orders/{orderNo}/pay", [Authorize] async (string orderNo, decimal? checkInCoinAmount, HttpContext context, AppDbContext db, IOrderLock orderLock, IEventBus events, UserGrowthService growthService) =>
        {
            var userId = context.User.GetUserId();
            if (await AccountStatusService.IsBannedAsync(db, userId, context.RequestAborted))
                return Results.BadRequest(new { message = "账号封禁期间不能支付订单" });
            await using var orderGuard = await orderLock.AcquireAsync($"user:{userId}:payment", context.RequestAborted);
            await using var transaction = await db.Database.BeginTransactionAsync(context.RequestAborted);

            // Cross-instance guard: the in-process lock only covers one API replica.
            // PostgreSQL advisory locks serialize all payments for this user until
            // this transaction commits or rolls back.
            if (db.Database.IsNpgsql())
            {
                var lockKey = $"payment:user:{userId}";
                await db.Database.ExecuteSqlInterpolatedAsync(
                    $"SELECT pg_advisory_xact_lock(hashtextextended({lockKey}, 0))",
                    context.RequestAborted);
            }

            var order = await db.Orders
                .Include(x => x.Items)
                .AsNoTracking()
                .FirstOrDefaultAsync(x => x.OrderNo == orderNo && x.UserId == userId, context.RequestAborted);
            var user = await db.Users
                .AsNoTracking()
                .FirstOrDefaultAsync(x => x.Id == userId, context.RequestAborted);
            if (order is null || user is null) return Results.NotFound();
            if (order.Status == OrderStatus.Paid)
            {
                return Results.Ok(new { message = "订单已支付", order.OrderNo, order.Status, balance = user.WalletBalance, checkInCoinBalance = user.CheckInCoinBalance });
            }
            if (order.Status != OrderStatus.Pending)
            {
                return Results.BadRequest(new { message = "订单已取消或不可支付" });
            }
            if (order.Type == OrderType.Recharge)
            {
                return Results.BadRequest(new { message = "充值订单请使用在线支付" });
            }

            UserCoupon? usedCoupon = null;
            if (order.UserCouponId.HasValue)
            {
                usedCoupon = await db.UserCoupons
                    .FirstOrDefaultAsync(x => x.Id == order.UserCouponId.Value && x.UserId == userId, context.RequestAborted);
                var coupon = usedCoupon is null
                    ? null
                    : await db.Coupons.FirstOrDefaultAsync(x => x.Id == usedCoupon.CouponId, context.RequestAborted);
                if (usedCoupon is null || coupon is null || GetCouponState(usedCoupon, coupon, DateTime.UtcNow) != "available")
                {
                    await db.Orders
                        .Where(x => x.Id == order.Id && x.Status == OrderStatus.Pending)
                        .ExecuteUpdateAsync(setters => setters.SetProperty(x => x.Status, OrderStatus.Cancelled), context.RequestAborted);
                    await transaction.CommitAsync(context.RequestAborted);
                    return Results.BadRequest(new { message = "订单使用的优惠券已失效，请重新下单" });
                }
            }

            var now = DateTime.UtcNow;
            if (OrderLifecycle.IsExpired(order, now))
            {
                await db.Orders
                    .Where(x => x.Id == order.Id && x.Status == OrderStatus.Pending)
                    .ExecuteUpdateAsync(setters => setters.SetProperty(x => x.Status, OrderStatus.Cancelled), context.RequestAborted);
                await transaction.CommitAsync(context.RequestAborted);
                return Results.BadRequest(new { message = "订单已超时自动取消" });
            }

            if (order.VipFreeResourceCount > 0)
            {
                var usage = await VipClaimQuota.GetUsageAsync(db, userId, now, context.RequestAborted);
                var (dailyUsed, monthlyUsed) = VipClaimQuota.IncludingOrder(
                    usage, order.CreatedAt, order.VipFreeResourceCount, now);
                if (dailyUsed > VipClaimQuota.DailyLimit
                    || monthlyUsed > VipClaimQuota.MonthlyLimit)
                {
                    await db.Orders
                        .Where(x => x.Id == order.Id && x.Status == OrderStatus.Pending)
                        .ExecuteUpdateAsync(setters => setters.SetProperty(x => x.Status, OrderStatus.Cancelled), context.RequestAborted);
                    await transaction.CommitAsync(context.RequestAborted);
                    return Results.BadRequest(new { message = "终身会员免费领取额度已变化，请重新下单" });
                }
            }

            if (!await IsWalletChannelEnabledAsync(db, order.Type))
            {
                return Results.BadRequest(new { message = "余额支付通道未启用，请联系管理员开启可用支付方式" });
            }
            var requestedCheckInCoins = checkInCoinAmount ?? 0m;
            if (!CheckInCoins.TryResolveAmount(
                requestedCheckInCoins,
                user.CheckInCoinBalance,
                order.PayableAmount,
                out var checkInCoinUsed,
                out var checkInCoinError))
            {
                return Results.BadRequest(new { message = checkInCoinError });
            }
            var starPayable = order.PayableAmount - checkInCoinUsed;
            if (user.WalletBalance < starPayable)
            {
                return Results.BadRequest(new { message = checkInCoinUsed > 0m
                    ? "星币余额不足，可减少签到币抵扣金额或先充值"
                    : "余额不足，请先充值或使用演示账号" });
            }

            List<ResourceItem> resources = [];
            MembershipPlan? membershipPlan = null;

            if (order.Type == OrderType.Resource)
            {
                var resourceIds = order.Items.Where(x => x.ResourceItemId.HasValue).Select(x => x.ResourceItemId!.Value).Distinct().ToArray();
                if (resourceIds.Length == 0) return Results.BadRequest(new { message = "订单缺少资源信息，无法支付" });

                resources = await db.Resources
                    .AsNoTracking()
                    .Where(x => resourceIds.Contains(x.Id))
                    .ToListAsync(context.RequestAborted);
                if (resources.Count != resourceIds.Length) return Results.BadRequest(new { message = "订单中的资源不存在，无法支付" });
                if (order.PayableAmount < 0m)
                {
                    await db.Orders.Where(x => x.Id == order.Id && x.Status == OrderStatus.Pending).ExecuteUpdateAsync(setters => setters.SetProperty(x => x.Status, OrderStatus.Cancelled), context.RequestAborted);
                    await transaction.CommitAsync(context.RequestAborted);
                    return Results.BadRequest(new { message = "订单金额无效，已取消" });
                }
                if (resources.Any(resource => GetInventoryAvailable(resource) <= 0))
                    return Results.BadRequest(new { message = "当前资源库存不足，请联系管理员补充交付库存" });
                if (resources.Any(resource => !resource.IsActive))
                {
                    await db.Orders.Where(x => x.Id == order.Id && x.Status == OrderStatus.Pending).ExecuteUpdateAsync(setters => setters.SetProperty(x => x.Status, OrderStatus.Cancelled), context.RequestAborted);
                    await transaction.CommitAsync(context.RequestAborted);
                    return Results.BadRequest(new { message = "订单中的资源已下架，订单已取消" });
                }
                if (resources.Any(resource => resource.PublishedAt > now))
                {
                    await db.Orders.Where(x => x.Id == order.Id && x.Status == OrderStatus.Pending).ExecuteUpdateAsync(setters => setters.SetProperty(x => x.Status, OrderStatus.Cancelled), context.RequestAborted);
                    await transaction.CommitAsync(context.RequestAborted);
                    return Results.BadRequest(new { message = "订单中的资源尚未上架，订单已取消" });
                }

                // Revalidate the VIP entitlement used at order creation. Coupon-bearing orders are
                // revalidated through UserCoupon above; orders without a coupon must not keep a VIP
                // discount or free claim after the membership ends.
                var isSingleResourceOrder = order.Items.Count == 1 && resources.Count == 1 && order.OriginalAmount == resources[0].Price;
                if (isSingleResourceOrder && order.CouponDiscountAmount == 0m)
                {
                    var activeVip = await GetActiveVipAsync(db, userId);
                    var expectedPayable = resources.Sum(resource => IsVipFree(resource, activeVip) ? 0m : CalculatePriceForVip(resource, activeVip));
                    var nonVipPayable = resources.Sum(resource => CalculatePriceForVip(resource, null));
                    if (order.PayableAmount < nonVipPayable && order.PayableAmount < expectedPayable)
                    {
                        await db.Orders.Where(x => x.Id == order.Id && x.Status == OrderStatus.Pending).ExecuteUpdateAsync(setters => setters.SetProperty(x => x.Status, OrderStatus.Cancelled), context.RequestAborted);
                        await transaction.CommitAsync(context.RequestAborted);
                        return Results.BadRequest(new { message = "会员权益已变化，请重新下单" });
                    }
                }

                var alreadyPurchased = await db.Orders
                    .Where(x => x.UserId == userId && x.Status == OrderStatus.Paid)
                    .AnyAsync(x => x.Items.Any(i => i.ResourceItemId.HasValue && resourceIds.Contains(i.ResourceItemId.Value)), context.RequestAborted);
                if (alreadyPurchased)
                {
                    await db.Orders
                        .Where(x => x.Id == order.Id && x.Status == OrderStatus.Pending)
                        .ExecuteUpdateAsync(setters => setters.SetProperty(x => x.Status, OrderStatus.Cancelled), context.RequestAborted);
                    await transaction.CommitAsync(context.RequestAborted);
                    await OrderLifecycle.CancelRedundantAsync(db, userId, context.RequestAborted);
                    return Results.BadRequest(new { message = "资源已购买，待支付订单已取消" });
                }
            }
            else if (order.Type == OrderType.Membership)
            {
                var activeVip = await GetActiveVipAsync(db, userId);
                if (activeVip?.plan.IsLifetime == true)
                {
                    await db.Orders
                        .Where(x => x.Id == order.Id && x.Status == OrderStatus.Pending)
                        .ExecuteUpdateAsync(setters => setters.SetProperty(x => x.Status, OrderStatus.Cancelled), context.RequestAborted);
                    await transaction.CommitAsync(context.RequestAborted);
                    await OrderLifecycle.CancelRedundantAsync(db, userId, context.RequestAborted);
                    return Results.BadRequest(new { message = "当前账号已开通终身会员，待支付订单已取消" });
                }

                var planId = order.Items.FirstOrDefault()?.MembershipPlanId;
                membershipPlan = planId.HasValue
                    ? await db.MembershipPlans.AsNoTracking().FirstOrDefaultAsync(x => x.Id == planId.Value, context.RequestAborted)
                    : null;
                if (membershipPlan is null) return Results.BadRequest(new { message = "会员套餐不存在，无法支付" });
            }
            else
            {
                return Results.BadRequest(new { message = "当前订单类型不支持余额支付" });
            }

            // Claim the order first. A concurrent request that already claimed it
            // must not continue to debit the wallet.
            var claimed = await db.Orders
                .Where(x => x.Id == order.Id && x.Status == OrderStatus.Pending)
                .ExecuteUpdateAsync(setters => setters
                    .SetProperty(x => x.Status, OrderStatus.Paid)
                    .SetProperty(x => x.PaidAt, now)
                    .SetProperty(x => x.CheckInCoinUsed, checkInCoinUsed), context.RequestAborted);
            if (claimed == 0)
            {
                await transaction.RollbackAsync(context.RequestAborted);
                var currentOrder = await db.Orders.AsNoTracking()
                    .FirstOrDefaultAsync(x => x.Id == order.Id, context.RequestAborted);
                var currentUser = await db.Users.AsNoTracking()
                    .FirstOrDefaultAsync(x => x.Id == userId, context.RequestAborted);
                if (currentOrder?.Status == OrderStatus.Paid)
                {
                    return Results.Ok(new { message = "订单已支付", currentOrder.OrderNo, currentOrder.Status, balance = currentUser?.WalletBalance ?? 0m, checkInCoinBalance = currentUser?.CheckInCoinBalance ?? 0m });
                }
                return Results.BadRequest(new { message = "订单状态已变化，请刷新后重试" });
            }

            // Conditional debit is the async-safe guard: both the star balance
            // and the check-in coin balance must still cover the requested split.
            var debited = await db.Users
                .Where(x => x.Id == userId
                    && x.WalletBalance >= starPayable
                    && x.CheckInCoinBalance >= checkInCoinUsed)
                .ExecuteUpdateAsync(setters => setters
                    .SetProperty(x => x.WalletBalance, x => x.WalletBalance - starPayable)
                    .SetProperty(x => x.CheckInCoinBalance, x => x.CheckInCoinBalance - checkInCoinUsed), context.RequestAborted);
            if (debited == 0)
            {
                await transaction.RollbackAsync(context.RequestAborted);
                return Results.BadRequest(new { message = "星币或签到币余额已变化，请刷新后重试" });
            }

            var walletAfter = await db.Users.AsNoTracking()
                .Where(x => x.Id == userId)
                .Select(x => new { x.WalletBalance, x.CheckInCoinBalance })
                .SingleAsync(context.RequestAborted);
            var balanceAfter = walletAfter.WalletBalance;

            if (order.Type == OrderType.Resource)
            {
                foreach (var resource in resources)
                {
                    // Conditional stock consumption: never sell below zero.
                    var stockClaimed = await db.Resources
                        .Where(x => x.Id == resource.Id && x.InventoryCapacity - x.Sales > 0)
                        .ExecuteUpdateAsync(setters => setters
                            .SetProperty(x => x.Sales, x => x.Sales + 1), context.RequestAborted);
                    if (stockClaimed == 0)
                    {
                        await transaction.RollbackAsync(context.RequestAborted);
                        return Results.BadRequest(new { message = "当前资源库存不足，请联系管理员补充交付库存" });
                    }

                    await EnsureDeliveryGrantAsync(db, userId, resource, order.Id);
                }
            }
            else if (membershipPlan is not null)
            {
                var current = await db.MembershipSubscriptions
                    .Where(x => x.UserId == userId
                        && x.IsActive
                        && x.StartsAt <= now
                        && (x.ExpiresAt == null || x.ExpiresAt >= now))
                    .OrderByDescending(x => x.CreatedAt)
                    .FirstOrDefaultAsync(context.RequestAborted);

                if (membershipPlan.IsLifetime)
                {
                    if (current is not null) current.IsActive = false;
                    db.MembershipSubscriptions.Add(new MembershipSubscription
                    {
                        UserId = userId,
                        MembershipPlanId = membershipPlan.Id,
                        StartsAt = now,
                        ExpiresAt = null,
                        IsActive = true
                    });
                }
                else if (current is not null && current.MembershipPlanId == membershipPlan.Id)
                {
                    var extendsFrom = current.ExpiresAt is not null && current.ExpiresAt > now ? current.ExpiresAt.Value : now;
                    current.ExpiresAt = extendsFrom.AddDays(membershipPlan.DurationDays);
                    current.ReminderSentAt = null;
                }
                else if (current is not null)
                {
                    var currentPlan = await db.MembershipPlans.FindAsync(new object?[] { current.MembershipPlanId }, context.RequestAborted);
                    var isUpgrade = currentPlan is null || membershipPlan.Price >= currentPlan.Price;
                    if (isUpgrade)
                    {
                        var remainingEnd = current.ExpiresAt is not null && current.ExpiresAt > now ? current.ExpiresAt.Value : now;
                        current.IsActive = false;
                        db.MembershipSubscriptions.Add(new MembershipSubscription
                        {
                            UserId = userId,
                            MembershipPlanId = membershipPlan.Id,
                            StartsAt = now,
                            ExpiresAt = remainingEnd.AddDays(membershipPlan.DurationDays),
                            IsActive = true
                        });
                    }
                    else
                    {
                        // Downgrades queue behind the current paid period instead of cutting it short.
                        var startsAt = current.ExpiresAt is not null && current.ExpiresAt > now ? current.ExpiresAt.Value : now;
                        db.MembershipSubscriptions.Add(new MembershipSubscription
                        {
                            UserId = userId,
                            MembershipPlanId = membershipPlan.Id,
                            StartsAt = startsAt,
                            ExpiresAt = startsAt.AddDays(membershipPlan.DurationDays),
                            IsActive = true
                        });
                    }
                }
                else
                {
                    db.MembershipSubscriptions.Add(new MembershipSubscription
                    {
                        UserId = userId,
                        MembershipPlanId = membershipPlan.Id,
                        StartsAt = now,
                        ExpiresAt = now.AddDays(membershipPlan.DurationDays),
                        IsActive = true
                    });
                }
            }

            order.Status = OrderStatus.Paid;
            order.PaidAt = now;
            order.CheckInCoinUsed = checkInCoinUsed;
            if (usedCoupon is not null)
            {
                usedCoupon.Status = UserCouponStatus.Used;
                usedCoupon.UsedAt = now;
                usedCoupon.UsedOrderId = order.Id;
                usedCoupon.UsedOrderNo = order.OrderNo;
            }

            var resourceIdsForPayment = order.Items.Where(x => x.ResourceItemId.HasValue).Select(x => x.ResourceItemId!.Value).Distinct().ToArray();
            var otherPendingOrders = await db.Orders.Include(x => x.Items)
                .Where(x => x.UserId == userId && x.Status == OrderStatus.Pending && x.Id != order.Id)
                .ToListAsync(context.RequestAborted);
            foreach (var pending in otherPendingOrders)
            {
                var sameTarget = order.Type == OrderType.Membership
                    ? pending.Type == OrderType.Membership
                    : pending.Type == OrderType.Resource
                        && pending.Items.Any(i => i.ResourceItemId.HasValue && resourceIdsForPayment.Contains(i.ResourceItemId.Value));
                if (sameTarget) pending.Status = OrderStatus.Cancelled;
            }

            var orderTitle = order.Title.Length > 50 ? order.Title[..50] + "..." : order.Title;
            var isRepurchase = await IsRepurchaseOrderAsync(db, userId, order, context.RequestAborted);
            var paidEventId = Guid.NewGuid();
            var paidNotification = new OrderPaidNotification(userId, order.OrderNo, orderTitle, order.PayableAmount, isRepurchase);
            await events.PublishAsync(paidEventId, NotificationEventTypes.OrderPaid, paidNotification, context.RequestAborted);
            // Write the notice in the same transaction so the unread dot is visible as soon as payment returns.
            await OrderPaidNotificationHandler.WriteAsync(db, paidEventId, paidNotification, context.RequestAborted);

            db.WalletTransactions.Add(new WalletTransaction
            {
                UserId = userId,
                Amount = -starPayable,
                BalanceAfter = balanceAfter,
                CheckInCoinAmount = -checkInCoinUsed,
                CheckInCoinBalanceAfter = walletAfter.CheckInCoinBalance,
                Type = WalletTransactionType.Payment,
                ReferenceType = "Order",
                ReferenceId = order.Id.ToString(),
                ReferenceNo = order.OrderNo,
                IdempotencyKey = $"order:{order.OrderNo}:pay",
                Note = $"支付订单 {order.OrderNo}"
            });

            db.PaymentAttempts.Add(new PaymentAttempt
            {
                OrderId = order.Id,
                UserId = userId,
                Provider = "wallet",
                ProviderReference = order.OrderNo,
                Amount = starPayable,
                Status = PaymentAttemptStatus.Succeeded,
                IdempotencyKey = $"order:{order.OrderNo}:wallet",
                CreatedAt = now,
                CompletedAt = now
            });

            var growthUser = await db.Users.FirstAsync(x => x.Id == userId, context.RequestAborted);
            await growthService.ApplyAsync(
                db,
                growthUser,
                order.PayableAmount,
                "OrderPaid",
                "Order",
                order.Id.ToString(),
                $"order:{order.Id}:xp",
                $"支付订单 {order.OrderNo} 获得经验",
                context.RequestAborted);

            try
            {
                await db.SaveChangesAsync(context.RequestAborted);
                await transaction.CommitAsync(context.RequestAborted);
            }
            catch (DbUpdateException)
            {
                await transaction.RollbackAsync(context.RequestAborted);
                db.ChangeTracker.Clear();
                var currentOrder = await db.Orders.AsNoTracking()
                    .FirstOrDefaultAsync(x => x.Id == order.Id, context.RequestAborted);
                var currentUser = await db.Users.AsNoTracking()
                    .FirstOrDefaultAsync(x => x.Id == userId, context.RequestAborted);
                if (currentOrder?.Status == OrderStatus.Paid)
                {
                    return Results.Ok(new { message = "订单已支付", currentOrder.OrderNo, currentOrder.Status, balance = currentUser?.WalletBalance ?? 0m, checkInCoinBalance = currentUser?.CheckInCoinBalance ?? 0m });
                }
                throw;
            }

            return Results.Ok(new { message = "支付成功", order.OrderNo, order.Status, balance = balanceAfter });
        });

        api.MapPost("/orders/{orderNo}/cancel", [Authorize] async (string orderNo, HttpContext context, AppDbContext db, IOrderLock orderLock) =>
        {
            var userId = context.User.GetUserId();
            await using var orderGuard = await orderLock.AcquireAsync($"user:{userId}:payment", context.RequestAborted);

            var order = await db.Orders
                .AsNoTracking()
                .FirstOrDefaultAsync(x => x.OrderNo == orderNo && x.UserId == userId, context.RequestAborted);
            if (order is null) return Results.NotFound();
            if (order.Status == OrderStatus.Paid) return Results.BadRequest(new { message = "已支付订单无法取消" });
            if (order.Status != OrderStatus.Pending) return Results.BadRequest(new { message = "当前订单不可取消" });

            var cancelled = await db.Orders
                .Where(x => x.Id == order.Id && x.Status == OrderStatus.Pending)
                .ExecuteUpdateAsync(setters => setters.SetProperty(x => x.Status, OrderStatus.Cancelled), context.RequestAborted);
            if (cancelled == 0)
            {
                var current = await db.Orders.AsNoTracking().FirstOrDefaultAsync(x => x.Id == order.Id, context.RequestAborted);
                if (current?.Status == OrderStatus.Paid) return Results.BadRequest(new { message = "已支付订单无法取消" });
                return Results.BadRequest(new { message = "当前订单不可取消" });
            }

            return Results.Ok(new { message = "订单已取消", order.OrderNo, Status = OrderStatus.Cancelled });
        });
    }

    private static async Task<IResult?> EnforcePendingOrderCapAsync(
        AppDbContext db,
        int userId,
        IConfiguration configuration,
        CancellationToken cancellationToken)
    {
        var limit = Math.Max(1, configuration.GetValue<int?>("Orders:MaxPendingPerUser") ?? 10);
        await OrderLifecycle.CancelExpiredAsync(db, userId);
        var pending = await db.Orders.CountAsync(
            order => order.UserId == userId && order.Status == OrderStatus.Pending,
            cancellationToken);
        if (pending < limit) return null;
        return Results.Json(new
        {
            message = "待支付订单过多，请先完成或取消现有订单",
            maxPendingOrders = limit
        }, statusCode: StatusCodes.Status429TooManyRequests);
    }

    private static async Task<bool> IsRepurchaseOrderAsync(AppDbContext db, int userId, Order order, CancellationToken cancellationToken)
    {
        if (order.Type == OrderType.Membership)
        {
            return await db.Orders.AnyAsync(
                x => x.UserId == userId
                    && x.Status == OrderStatus.Paid
                    && x.Type == OrderType.Membership
                    && x.Id != order.Id,
                cancellationToken);
        }

        var resourceIds = order.Items
            .Where(item => item.ResourceItemId.HasValue)
            .Select(item => item.ResourceItemId!.Value)
            .Distinct()
            .ToArray();
        if (resourceIds.Length == 0) return false;

        return await db.Orders.AnyAsync(
            x => x.UserId == userId
                && x.Status == OrderStatus.Paid
                && x.Type == OrderType.Resource
                && x.Id != order.Id
                && x.Items.Any(item => item.ResourceItemId.HasValue && resourceIds.Contains(item.ResourceItemId.Value)),
            cancellationToken);
    }

    private static bool TryNormalizeOrderLocation(string? value, out string normalized)
    {
        normalized = string.Empty;
        if (string.IsNullOrWhiteSpace(value)) return false;
        var parts = value.Split(',', StringSplitOptions.TrimEntries);
        if (parts.Length != 2) return false;
        if (!double.TryParse(parts[0], NumberStyles.Float, CultureInfo.InvariantCulture, out var latitude)
            || !double.TryParse(parts[1], NumberStyles.Float, CultureInfo.InvariantCulture, out var longitude))
            return false;
        if (latitude is < -90 or > 90 || longitude is < -180 or > 180) return false;
        normalized = $"{latitude:F6}, {longitude:F6}";
        return true;
    }

    private static string? NormalizeClientRequestId(string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return null;
        }

        var normalized = value.Trim().ToLowerInvariant();
        return normalized.Length <= 100 ? normalized : null;
    }

    private static async Task<Order?> FindOrderByClientRequestIdAsync(AppDbContext db, int userId, string clientRequestId)
        => await db.Orders
            .AsNoTracking()
            .FirstOrDefaultAsync(x => x.UserId == userId && x.ClientRequestId == clientRequestId);

    private static object ToOrderResponse(Order order) => new
    {
        order.OrderNo,
        order.PayableAmount,
        order.DiscountAmount,
        order.CouponDiscountAmount,
        order.CouponCode,
        order.Status,
        order.Title,
        order.CreatedAt,
        expiresAt = OrderLifecycle.GetExpiresAt(order)
    };
}
