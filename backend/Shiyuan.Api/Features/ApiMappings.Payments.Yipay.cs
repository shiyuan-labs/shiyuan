using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Contracts;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Infrastructure;
using Shiyuan.Api.Platform.Growth;
using Shiyuan.Api.Platform.Moderation;
using Shiyuan.Api.Platform.Notifications;
using Shiyuan.Api.Platform.Orders;
using Shiyuan.Api.Platform.Outbox;
using Shiyuan.Api.Platform.Payments;
using Shiyuan.Api.Platform.Recharge;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static void MapYipayPaymentApi(RouteGroupBuilder api)
    {
        api.MapPost("/orders/{orderNo}/yipay", [Authorize] async (
            string orderNo,
            YipayPayRequest request,
            HttpContext context,
            AppDbContext db,
            YipayService yipay,
            CancellationToken cancellationToken) =>
        {
            if (!yipay.IsConfigured)
            {
                return Results.BadRequest(new { message = "易支付尚未配置，请联系管理员" });
            }

            var userId = context.User.GetUserId();
            if (await AccountStatusService.IsBannedAsync(db, userId, cancellationToken))
            {
                return Results.BadRequest(new { message = "账号封禁期间不能支付订单" });
            }

            var order = await db.Orders.AsNoTracking()
                .FirstOrDefaultAsync(x => x.OrderNo == orderNo && x.UserId == userId, cancellationToken);
            if (order is null) return Results.NotFound();
            if (order.Status == OrderStatus.Paid) return Results.BadRequest(new { message = "订单已支付" });
            if (order.Status != OrderStatus.Pending) return Results.BadRequest(new { message = "订单当前不可支付" });
            if (OrderLifecycle.IsExpired(order, DateTime.UtcNow))
            {
                return Results.BadRequest(new { message = "订单已超时自动取消" });
            }
            var payableCny = StarCurrency.ToCny(order.PayableAmount);
            if (payableCny <= 0m)
            {
                return Results.BadRequest(new { message = "该订单无需在线支付" });
            }

            var channelCode = request.ChannelCode?.Trim().ToLowerInvariant() ?? string.Empty;
            if (string.IsNullOrWhiteSpace(channelCode))
            {
                return Results.BadRequest(new { message = "请选择支付方式" });
            }

            var channel = await db.PaymentChannels.AsNoTracking()
                .FirstOrDefaultAsync(x => x.Code == channelCode && x.IsActive, cancellationToken);
            if (channel is null
                || !string.Equals(channel.Provider, "Yipay", StringComparison.OrdinalIgnoreCase))
            {
                return Results.BadRequest(new { message = "该支付方式未接入易支付" });
            }

            var supported = order.Type switch
            {
                OrderType.Membership => channel.SupportsMembership,
                OrderType.Recharge => true,
                _ => channel.SupportsResource
            };
            if (!supported)
            {
                return Results.BadRequest(new { message = "该支付方式不支持当前订单" });
            }

            string payUrl;
            try
            {
                payUrl = yipay.BuildPayUrl(channel.Code, order.OrderNo, payableCny, order.Title);
            }
            catch (InvalidOperationException exception)
            {
                return Results.BadRequest(new { message = exception.Message });
            }

            var now = DateTime.UtcNow;
            var attemptKey = $"order:{order.OrderNo}:yipay:{channel.Code}";
            var attempt = await db.PaymentAttempts
                .FirstOrDefaultAsync(x => x.IdempotencyKey == attemptKey, cancellationToken);
            if (attempt is null)
            {
                db.PaymentAttempts.Add(new PaymentAttempt
                {
                    OrderId = order.Id,
                    UserId = userId,
                    Provider = "Yipay",
                    ProviderReference = order.OrderNo,
                    Amount = order.PayableAmount,
                    Status = PaymentAttemptStatus.Created,
                    IdempotencyKey = attemptKey,
                    CreatedAt = now
                });
            }
            else if (attempt.Status != PaymentAttemptStatus.Succeeded)
            {
                attempt.ProviderReference = order.OrderNo;
                attempt.Amount = order.PayableAmount;
                attempt.Status = PaymentAttemptStatus.Created;
                attempt.ErrorCode = string.Empty;
                attempt.ErrorMessage = string.Empty;
            }
            await db.SaveChangesAsync(cancellationToken);

            return Results.Ok(new
            {
                payUrl,
                orderNo = order.OrderNo,
                channelCode = channel.Code,
                provider = "Yipay"
            });
        });

        api.MapMethods("/payments/yipay/notify", ["GET", "POST"], async (
            HttpContext context,
            AppDbContext db,
            YipayService yipay,
            IOrderLock orderLock,
            IEventBus events,
            UserGrowthService growthService,
            CancellationToken cancellationToken) =>
        {
            var parameters = await ReadYipayParametersAsync(context, cancellationToken);
            if (!yipay.TryVerifyNotify(parameters, out var notification))
            {
                return Results.Text("fail", statusCode: StatusCodes.Status400BadRequest);
            }

            if (!YipayService.IsPaidStatus(notification.Status))
            {
                // Non-success states are acknowledged so the provider does not retry them.
                return Results.Text("success");
            }

            var order = await db.Orders.AsNoTracking()
                .FirstOrDefaultAsync(x => x.OrderNo == notification.OrderNo, cancellationToken);
            if (order is null) return Results.Text("fail", statusCode: StatusCodes.Status400BadRequest);
            if (Math.Abs(StarCurrency.ToCny(order.PayableAmount) - notification.Amount) > 0.01m)
            {
                return Results.Text("fail", statusCode: StatusCodes.Status400BadRequest);
            }
            if (order.Status == OrderStatus.Paid) return Results.Text("success");
            if (order.Status != OrderStatus.Pending) return Results.Text("fail", statusCode: StatusCodes.Status400BadRequest);
            if (OrderLifecycle.IsExpired(order, DateTime.UtcNow)) return Results.Text("fail", statusCode: StatusCodes.Status400BadRequest);

            await using var guard = await orderLock.AcquireAsync($"user:{order.UserId}:payment", cancellationToken);
            await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);

            if (db.Database.IsNpgsql())
            {
                var lockKey = $"payment:user:{order.UserId}";
                await db.Database.ExecuteSqlInterpolatedAsync(
                    $"SELECT pg_advisory_xact_lock(hashtextextended({lockKey}, 0))",
                    cancellationToken);
            }

            var result = await CompleteYipayOrderAsync(db, notification, events, growthService, cancellationToken);
            if (!result.Success)
            {
                await transaction.RollbackAsync(cancellationToken);
                return Results.Text("fail", statusCode: StatusCodes.Status400BadRequest);
            }

            try
            {
                await db.SaveChangesAsync(cancellationToken);
                await transaction.CommitAsync(cancellationToken);
            }
            catch
            {
                await transaction.RollbackAsync(cancellationToken);
                throw;
            }

            return Results.Text("success");
        });
    }

    private static async Task<Dictionary<string, string>> ReadYipayParametersAsync(
        HttpContext context,
        CancellationToken cancellationToken)
    {
        var parameters = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var pair in context.Request.Query)
        {
            parameters[pair.Key] = pair.Value.ToString();
        }

        if (context.Request.HasFormContentType)
        {
            var form = await context.Request.ReadFormAsync(cancellationToken);
            foreach (var pair in form)
            {
                parameters[pair.Key] = pair.Value.ToString();
            }
        }

        return parameters;
    }

    /// <summary>
    /// Completes an externally paid order. The caller owns the transaction and
    /// the user payment advisory lock; wallet debits are never performed here.
    /// </summary>
    private static async Task<(bool Success, string Message)> CompleteYipayOrderAsync(
        AppDbContext db,
        YipayNotification notification,
        IEventBus events,
        UserGrowthService growthService,
        CancellationToken cancellationToken)
    {
        var now = DateTime.UtcNow;
        var order = await db.Orders
            .Include(x => x.Items)
            .FirstOrDefaultAsync(x => x.OrderNo == notification.OrderNo, cancellationToken);
        if (order is null) return (false, "订单不存在");
        if (order.Status == OrderStatus.Paid) return (true, "订单已支付");
        if (order.Status != OrderStatus.Pending) return (false, "订单当前不可支付");
        if (Math.Abs(StarCurrency.ToCny(order.PayableAmount) - notification.Amount) > 0.01m) return (false, "支付金额与订单金额不一致");
        if (OrderLifecycle.IsExpired(order, now)) return (false, "订单已超时");

        if (order.Type == OrderType.Recharge)
        {
            return await CompleteRechargeOrderAsync(db, order, notification, cancellationToken);
        }

        var userId = order.UserId;

        UserCoupon? usedCoupon = null;
        if (order.UserCouponId.HasValue)
        {
            usedCoupon = await db.UserCoupons
                .FirstOrDefaultAsync(x => x.Id == order.UserCouponId.Value && x.UserId == userId, cancellationToken);
            var coupon = usedCoupon is null
                ? null
                : await db.Coupons.FirstOrDefaultAsync(x => x.Id == usedCoupon.CouponId, cancellationToken);
            if (usedCoupon is null || coupon is null || GetCouponState(usedCoupon, coupon, now) != "available")
            {
                return (false, "订单使用的优惠券已失效");
            }
        }

        List<ResourceItem> resources = [];
        MembershipPlan? membershipPlan = null;

        if (order.Type == OrderType.Resource)
        {
            var resourceIds = order.Items.Where(x => x.ResourceItemId.HasValue)
                .Select(x => x.ResourceItemId!.Value)
                .Distinct()
                .ToArray();
            if (resourceIds.Length == 0) return (false, "订单缺少资源信息");

            resources = await db.Resources.AsNoTracking()
                .Where(x => resourceIds.Contains(x.Id))
                .ToListAsync(cancellationToken);
            if (resources.Count != resourceIds.Length) return (false, "订单中的资源不存在");
            if (order.PayableAmount < 0m) return (false, "订单金额无效");
            if (resources.Any(resource => GetInventoryAvailable(resource) <= 0)) return (false, "资源库存不足");
            if (resources.Any(resource => !resource.IsActive)) return (false, "订单中的资源已下架");
            if (resources.Any(resource => resource.PublishedAt > now)) return (false, "订单中的资源尚未上架");

            var isSingleResourceOrder = order.Items.Count == 1 && resources.Count == 1 && order.OriginalAmount == resources[0].Price;
            if (isSingleResourceOrder && order.CouponDiscountAmount == 0m)
            {
                var activeVip = await GetActiveVipAsync(db, userId);
                var expectedPayable = resources.Sum(resource => IsVipFree(resource, activeVip) ? 0m : CalculatePriceForVip(resource, activeVip));
                var nonVipPayable = resources.Sum(resource => CalculatePriceForVip(resource, null));
                if (order.PayableAmount < nonVipPayable && order.PayableAmount < expectedPayable)
                {
                    return (false, "会员权益已变化，请重新下单");
                }
            }

            var alreadyPurchased = await db.Orders
                .Where(x => x.UserId == userId && x.Status == OrderStatus.Paid)
                .AnyAsync(x => x.Items.Any(i => i.ResourceItemId.HasValue && resourceIds.Contains(i.ResourceItemId.Value)), cancellationToken);
            if (alreadyPurchased) return (false, "资源已购买");
        }
        else if (order.Type == OrderType.Membership)
        {
            var activeVip = await GetActiveVipAsync(db, userId);
            if (activeVip?.plan.IsLifetime == true) return (false, "当前账号已开通终身会员");

            var planId = order.Items.FirstOrDefault()?.MembershipPlanId;
            membershipPlan = planId.HasValue
                ? await db.MembershipPlans.AsNoTracking().FirstOrDefaultAsync(x => x.Id == planId.Value, cancellationToken)
                : null;
            if (membershipPlan is null) return (false, "会员套餐不存在");
        }
        else
        {
            return (false, "当前订单类型不支持在线支付");
        }

        var claimed = await db.Orders
            .Where(x => x.Id == order.Id && x.Status == OrderStatus.Pending)
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(x => x.Status, OrderStatus.Paid)
                .SetProperty(x => x.PaidAt, now), cancellationToken);
        if (claimed == 0)
        {
            var current = await db.Orders.AsNoTracking()
                .FirstOrDefaultAsync(x => x.Id == order.Id, cancellationToken);
            return current?.Status == OrderStatus.Paid
                ? (true, "订单已支付")
                : (false, "订单状态已变化");
        }

        order.Status = OrderStatus.Paid;
        order.PaidAt = now;

        if (order.Type == OrderType.Resource)
        {
            foreach (var resource in resources)
            {
                var stockClaimed = await db.Resources
                    .Where(x => x.Id == resource.Id && x.InventoryCapacity - x.Sales > 0)
                    .ExecuteUpdateAsync(setters => setters
                        .SetProperty(x => x.Sales, x => x.Sales + 1), cancellationToken);
                if (stockClaimed == 0) return (false, "资源库存不足");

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
                .FirstOrDefaultAsync(cancellationToken);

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
                var currentPlan = await db.MembershipPlans.FindAsync(new object?[] { current.MembershipPlanId }, cancellationToken);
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

        if (usedCoupon is not null)
        {
            usedCoupon.Status = UserCouponStatus.Used;
            usedCoupon.UsedAt = now;
            usedCoupon.UsedOrderId = order.Id;
            usedCoupon.UsedOrderNo = order.OrderNo;
        }

        var resourceIdsForPayment = order.Items.Where(x => x.ResourceItemId.HasValue)
            .Select(x => x.ResourceItemId!.Value)
            .Distinct()
            .ToArray();
        var otherPendingOrders = await db.Orders.Include(x => x.Items)
            .Where(x => x.UserId == userId && x.Status == OrderStatus.Pending && x.Id != order.Id)
            .ToListAsync(cancellationToken);
        foreach (var pending in otherPendingOrders)
        {
            var sameTarget = order.Type == OrderType.Membership
                ? pending.Type == OrderType.Membership
                : pending.Type == OrderType.Resource
                    && pending.Items.Any(i => i.ResourceItemId.HasValue && resourceIdsForPayment.Contains(i.ResourceItemId.Value));
            if (sameTarget) pending.Status = OrderStatus.Cancelled;
        }

        var orderTitle = order.Title.Length > 50 ? order.Title[..50] + "..." : order.Title;
        var isRepurchase = await IsRepurchaseOrderAsync(db, userId, order, cancellationToken);
        var paidEventId = Guid.NewGuid();
        var paidNotification = new OrderPaidNotification(userId, order.OrderNo, orderTitle, order.PayableAmount, isRepurchase);
        await events.PublishAsync(paidEventId, NotificationEventTypes.OrderPaid, paidNotification, cancellationToken);
        await OrderPaidNotificationHandler.WriteAsync(db, paidEventId, paidNotification, cancellationToken);

        var attempt = await db.PaymentAttempts
            .Where(x => x.OrderId == order.Id && x.Provider == "Yipay")
            .OrderByDescending(x => x.CreatedAt)
            .FirstOrDefaultAsync(cancellationToken);
        if (attempt is not null)
        {
            attempt.ProviderReference = notification.TradeNo;
            attempt.Amount = order.PayableAmount;
            attempt.Status = PaymentAttemptStatus.Succeeded;
            attempt.ErrorCode = string.Empty;
            attempt.ErrorMessage = string.Empty;
            attempt.CompletedAt = now;
        }

        var growthUser = await db.Users.FirstAsync(x => x.Id == userId, cancellationToken);
        await growthService.ApplyAsync(
            db,
            growthUser,
            order.PayableAmount,
            "OrderPaid",
            "Order",
            order.Id.ToString(),
            $"order:{order.Id}:xp",
            $"支付订单 {order.OrderNo} 获得经验",
            cancellationToken);

        return (true, "支付完成");
    }

    private static async Task<(bool Success, string Message)> CompleteRechargeOrderAsync(
        AppDbContext db,
        Order order,
        YipayNotification notification,
        CancellationToken cancellationToken)
    {
        var now = DateTime.UtcNow;
        var claimed = await db.Orders
            .Where(x => x.Id == order.Id && x.Status == OrderStatus.Pending)
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(x => x.Status, OrderStatus.Paid)
                .SetProperty(x => x.PaidAt, now), cancellationToken);
        if (claimed == 0)
        {
            var current = await db.Orders.AsNoTracking()
                .FirstOrDefaultAsync(x => x.Id == order.Id, cancellationToken);
            return current?.Status == OrderStatus.Paid
                ? (true, "订单已支付")
                : (false, "订单状态已变化");
        }

        order.Status = OrderStatus.Paid;
        order.PaidAt = now;

        RechargeSnapshot? snapshot = null;
        if (!string.IsNullOrWhiteSpace(order.RechargeSnapshot))
        {
            try
            {
                snapshot = JsonSerializer.Deserialize<RechargeSnapshot>(order.RechargeSnapshot, RechargeJsonOptions);
            }
            catch (JsonException)
            {
                // Fall back to the 1:1 base amount if an old/corrupt snapshot exists.
            }
        }

        var user = await db.Users.FirstAsync(x => x.Id == order.UserId, cancellationToken);
        var baseStars = snapshot?.BaseStars ?? order.PayableAmount;
        var bonusStars = snapshot?.BonusStars ?? 0m;
        var totalStars = baseStars + bonusStars;
        user.WalletBalance += totalStars;
        db.WalletTransactions.Add(new WalletTransaction
        {
            UserId = order.UserId,
            Amount = totalStars,
            BalanceAfter = user.WalletBalance,
            CheckInCoinAmount = 0m,
            CheckInCoinBalanceAfter = user.CheckInCoinBalance,
            Type = WalletTransactionType.Recharge,
            ReferenceType = "Recharge",
            ReferenceId = order.Id.ToString(),
            ReferenceNo = order.OrderNo,
            IdempotencyKey = $"recharge:{order.Id}:credit",
            Note = snapshot is null
                ? $"充值到账 {totalStars:F2} 星币"
                : $"充值到账 {totalStars:F2} 星币（基础 {baseStars:F2}，赠送 {bonusStars:F2}）"
        });

        var bonusResources = new List<ResourceItem>();
        var bonusResourceIds = snapshot?.BonusResourceIds ?? [];
        if (bonusResourceIds.Length > 0)
        {
            bonusResources = await db.Resources
                .Where(x => bonusResourceIds.Contains(x.Id))
                .ToListAsync(cancellationToken);
            foreach (var resource in bonusResources)
            {
                await EnsureDeliveryGrantAsync(db, order.UserId, resource, order.Id);
                if (order.Items.All(item => item.ResourceItemId != resource.Id))
                {
                    order.Items.Add(new OrderItem
                    {
                        OrderId = order.Id,
                        ResourceItemId = resource.Id,
                        SnapshotTitle = resource.Title,
                        Price = 0m,
                        Quantity = 1
                    });
                }
            }
        }

        string? membershipName = null;
        if (snapshot?.BonusMembershipPlanId is int membershipPlanId)
        {
            var plan = await db.MembershipPlans.AsNoTracking()
                .FirstOrDefaultAsync(x => x.Id == membershipPlanId, cancellationToken);
            if (plan is not null)
            {
                await GrantRechargeMembershipAsync(
                    db, order.UserId, plan, snapshot.BonusMembershipDays, now, order.Id, cancellationToken);
                membershipName = plan.Name;
            }
        }

        var attempt = await db.PaymentAttempts
            .Where(x => x.OrderId == order.Id && x.Provider == "Yipay")
            .OrderByDescending(x => x.CreatedAt)
            .FirstOrDefaultAsync(cancellationToken);
        if (attempt is not null)
        {
            attempt.ProviderReference = notification.TradeNo;
            attempt.Amount = order.PayableAmount;
            attempt.Status = PaymentAttemptStatus.Succeeded;
            attempt.ErrorCode = string.Empty;
            attempt.ErrorMessage = string.Empty;
            attempt.CompletedAt = now;
        }

        var bonusParts = new List<string>();
        if (bonusStars > 0m) bonusParts.Add($"赠送 {bonusStars:F2} 星币");
        if (bonusResources.Count > 0) bonusParts.Add($"赠送资源：{string.Join("、", bonusResources.Select(x => x.Title))}");
        if (!string.IsNullOrWhiteSpace(membershipName)) bonusParts.Add($"赠送会员：{membershipName}");

        db.Notices.Add(new Notice
        {
            Kind = NoticeKind.System,
            UserId = order.UserId,
            Title = "充值到账",
            Summary = $"充值 {order.PayableAmount:F2} 元",
            Content = $"充值成功，到账 {totalStars:F2} 星币。{(bonusParts.Count > 0 ? string.Join("；", bonusParts) + "。" : string.Empty)}",
            Level = NoticeLevel.Success,
            TargetScope = "User",
            IsActive = true
        });

        return (true, "充值完成");
    }

    private static async Task GrantRechargeMembershipAsync(
        AppDbContext db,
        int userId,
        MembershipPlan plan,
        int bonusDays,
        DateTime now,
        int orderId,
        CancellationToken cancellationToken)
    {
        var active = await db.MembershipSubscriptions
            .Where(x => x.UserId == userId
                && x.IsActive
                && x.StartsAt <= now
                && (x.ExpiresAt == null || x.ExpiresAt >= now))
            .OrderByDescending(x => x.CreatedAt)
            .FirstOrDefaultAsync(cancellationToken);
        var currentPlan = active is null
            ? null
            : await db.MembershipPlans.AsNoTracking()
                .FirstOrDefaultAsync(x => x.Id == active.MembershipPlanId, cancellationToken);
        if (currentPlan?.IsLifetime == true) return;

        var days = bonusDays > 0 ? bonusDays : plan.DurationDays;
        if (plan.IsLifetime)
        {
            var actives = await db.MembershipSubscriptions
                .Where(x => x.UserId == userId && x.IsActive)
                .ToListAsync(cancellationToken);
            foreach (var subscription in actives)
            {
                subscription.IsActive = false;
                subscription.ExpiresAt = now;
            }
            db.MembershipSubscriptions.Add(new MembershipSubscription
            {
                UserId = userId,
                MembershipPlanId = plan.Id,
                StartsAt = now,
                ExpiresAt = null,
                SourceOrderId = orderId,
                IsActive = true
            });
            return;
        }

        if (active is not null && active.MembershipPlanId == plan.Id)
        {
            // Keep the paid subscription untouched and append a separate
            // bonus term so a recharge refund can revoke only this grant.
            var startsAt = active.ExpiresAt is not null && active.ExpiresAt > now ? active.ExpiresAt.Value : now;
            db.MembershipSubscriptions.Add(new MembershipSubscription
            {
                UserId = userId,
                MembershipPlanId = plan.Id,
                StartsAt = startsAt,
                ExpiresAt = startsAt.AddDays(days),
                SourceOrderId = orderId,
                IsActive = true
            });
            return;
        }

        if (active is not null)
        {
            var isUpgrade = currentPlan is null || plan.Price >= currentPlan.Price;
            if (isUpgrade)
            {
                var remainingEnd = active.ExpiresAt is not null && active.ExpiresAt > now ? active.ExpiresAt.Value : now;
                active.IsActive = false;
                db.MembershipSubscriptions.Add(new MembershipSubscription
                {
                    UserId = userId,
                    MembershipPlanId = plan.Id,
                    StartsAt = now,
                    ExpiresAt = remainingEnd.AddDays(days),
                    SourceOrderId = orderId,
                    IsActive = true
                });
            }
            else
            {
                var startsAt = active.ExpiresAt is not null && active.ExpiresAt > now ? active.ExpiresAt.Value : now;
                db.MembershipSubscriptions.Add(new MembershipSubscription
                {
                    UserId = userId,
                    MembershipPlanId = plan.Id,
                    StartsAt = startsAt,
                    ExpiresAt = startsAt.AddDays(days),
                    SourceOrderId = orderId,
                    IsActive = true
                });
            }
            return;
        }

        db.MembershipSubscriptions.Add(new MembershipSubscription
        {
            UserId = userId,
            MembershipPlanId = plan.Id,
            StartsAt = now,
            ExpiresAt = now.AddDays(days),
            SourceOrderId = orderId,
            IsActive = true
        });
    }
}
