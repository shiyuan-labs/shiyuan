using Microsoft.AspNetCore.Authorization;
using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using System.Text;
using Shiyuan.Api.Contracts;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Infrastructure;
using Shiyuan.Api.Platform.Growth;
using Shiyuan.Api.Platform.Media;
using Shiyuan.Api.Platform.Moderation;
using Shiyuan.Api.Platform.Cache;
using Shiyuan.Api.Platform.Orders;
using Shiyuan.Api.Platform.Storage;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static void MapAccountApi(RouteGroupBuilder account)
    {
        account.MapGet("/dashboard", async (HttpContext context, AppDbContext db) =>
        {
            var userId = context.User.GetUserId();
            var user = await db.Users.FindAsync(userId);
            if (user is null) return Results.NotFound();
            var adminRole = await FindAdminRoleAsync(db, user.AdminRoleId);

            var vip = await GetActiveVipAsync(db, userId);
            var purchasedResourceIds = await db.Orders.Where(x => x.UserId == userId && x.Status == OrderStatus.Paid)
                .SelectMany(x => x.Items.Where(i => i.ResourceItemId != null).Select(i => i.ResourceItemId!.Value))
                .ToListAsync();
            var favorites = await db.Favorites.CountAsync(x => x.UserId == userId)
                + await db.BundleFavorites.CountAsync(x => x.UserId == userId);
            var ticketCount = await db.CustomerServiceTickets.CountAsync(x => x.UserId == userId);
            var pendingRefundCount = await db.RefundRequests.CountAsync(x => x.UserId == userId && x.Status == RefundStatus.Pending);
            var unbanAppealStatus = await db.UnbanAppeals.Where(x => x.UserId == userId).Select(x => (UnbanAppealStatus?)x.Status).FirstOrDefaultAsync();
            var today = CheckInService.Today();
            var todayCheckIn = await db.UserCheckIns.AsNoTracking()
                .FirstOrDefaultAsync(x => x.UserId == userId && x.CheckInDate == today);
            return Results.Ok(new
            {
                user = ToUserDto(user, adminRole, isVip: vip is not null),
                growth = BuildGrowthDto(user, todayCheckIn),
                unbanAppealStatus = unbanAppealStatus?.ToString(),
                canAppealUnban = user.BannedAt.HasValue && unbanAppealStatus is null,
                vip = vip is null ? null : new { vip.Value.plan.Name, vip.Value.plan.DiscountRate, vip.Value.subscription.ExpiresAt, vip.Value.plan.IsLifetime },
                stats = new
                {
                    orders = await db.Orders.CountAsync(x => x.UserId == userId),
                    purchasedResources = purchasedResourceIds.Count,
                    favorites,
                    pendingOrders = await db.Orders.CountAsync(x => x.UserId == userId && x.Status == OrderStatus.Pending),
                    tickets = ticketCount,
                    pendingRefunds = pendingRefundCount
                }
            });
        });

        account.MapGet("/orders", async (HttpContext context, AppDbContext db) =>
        {
            var userId = context.User.GetUserId();
            await OrderLifecycle.CancelExpiredAsync(db, userId);
            await OrderLifecycle.CancelRedundantAsync(db, userId);
            var orders = await db.Orders.Include(x => x.Items).Where(x => x.UserId == userId).OrderByDescending(x => x.CreatedAt).ToListAsync();
            var resourceIds = orders
                .SelectMany(x => x.Items)
                .Where(x => x.ResourceItemId.HasValue)
                .Select(x => x.ResourceItemId!.Value)
                .Distinct()
                .ToList();
            var resourceInfo = await db.Resources.AsNoTracking()
                .Where(x => resourceIds.Contains(x.Id))
                .Select(x => new { x.Id, x.Slug, x.MemberPrice })
                .ToListAsync();
            var resourceSlugMap = resourceInfo.ToDictionary(x => x.Id, x => x.Slug);
            var resourceMemberPriceMap = resourceInfo.ToDictionary(x => x.Id, x => x.MemberPrice);
            var couponCodes = orders
                .Select(x => x.CouponCode)
                .Where(x => !string.IsNullOrWhiteSpace(x))
                .ToHashSet(StringComparer.OrdinalIgnoreCase);
            var couponNameMap = couponCodes.Count == 0
                ? new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase)
                : (await db.Coupons.AsNoTracking()
                    .Select(x => new { x.Code, x.Name })
                    .ToListAsync())
                    .Where(x => couponCodes.Contains(x.Code))
                    .GroupBy(x => x.Code, StringComparer.OrdinalIgnoreCase)
                    .ToDictionary(x => x.Key, x => x.First().Name, StringComparer.OrdinalIgnoreCase);
            return Results.Ok(orders.Select(order => ToOrderDto(
                order,
                resourceSlugMap,
                couponName: couponNameMap.GetValueOrDefault(order.CouponCode),
                resourceMemberPriceMap: resourceMemberPriceMap)));
        });

        account.MapGet("/tickets", async (HttpContext context, AppDbContext db) =>
        {
            var userId = context.User.GetUserId();
            var cutoff = DateTime.UtcNow.AddDays(-3);
            var tickets = await db.CustomerServiceTickets
                .Where(x => x.UserId == userId
                    && (x.Status != TicketStatus.Closed || (x.ResolvedAt ?? x.UpdatedAt) > cutoff))
                .OrderByDescending(x => x.UpdatedAt)
                .ToListAsync();
            var orderMap = await LoadOrderNumberMapAsync(db, tickets.Where(x => x.OrderId.HasValue).Select(x => x.OrderId!.Value));
            return Results.Ok(tickets.Select(ticket => ToTicketDto(ticket, orderMap)));
        });

        account.MapGet("/tickets/{id:int}", async (int id, HttpContext context, AppDbContext db) =>
        {
            var userId = context.User.GetUserId();
            var ticket = await db.CustomerServiceTickets.AsNoTracking()
                .FirstOrDefaultAsync(x => x.Id == id && x.UserId == userId);
            if (ticket is null || !IsTicketVisibleToUser(ticket, DateTime.UtcNow))
                return Results.NotFound();
            return Results.Ok(await BuildUserTicketDetailAsync(db, ticket));
        });

        account.MapPut("/tickets/{id:int}", async (int id, UpdateTicketRequest request, HttpContext context, AppDbContext db) =>
        {
            var userId = context.User.GetUserId();
            var ticket = await db.CustomerServiceTickets
                .FirstOrDefaultAsync(x => x.Id == id && x.UserId == userId);
            if (ticket is null || !IsTicketVisibleToUser(ticket, DateTime.UtcNow))
                return Results.NotFound();
            if (string.IsNullOrWhiteSpace(request.Subject) || string.IsNullOrWhiteSpace(request.Content))
                return Results.BadRequest(new { message = "工单主题和问题描述不能为空" });
            if (request.Subject.Trim().Length > InputLimits.TicketSubject || request.Content.Trim().Length > InputLimits.TicketContent)
                return Results.BadRequest(new { message = $"工单主题不能超过 {InputLimits.TicketSubject} 字，问题描述不能超过 {InputLimits.TicketContent} 字" });
            if (!CanEditTicket(ticket))
                return Results.BadRequest(new { message = "客服已回复或变更过工单状态，不能再修改主题和问题描述，可以在下方追加回复" });

            var now = DateTime.UtcNow;
            ticket.Subject = request.Subject.Trim();
            ticket.Content = request.Content.Trim();
            ticket.UpdatedAt = now;
            db.TicketMessages.Add(new TicketMessage
            {
                TicketId = ticket.Id,
                UserId = userId,
                SenderRole = "System",
                SenderName = "系统",
                Content = "用户更新了工单主题和问题描述。",
                CreatedAt = now
            });
            await db.SaveChangesAsync();
            return Results.Ok(await BuildUserTicketDetailAsync(db, ticket));
        });

        account.MapPost("/tickets/{id:int}/messages", async (int id, ReplyTicketRequest request, IConfiguration configuration, HttpContext context, AppDbContext db) =>
        {
            var userId = context.User.GetUserId();
            var ticket = await db.CustomerServiceTickets
                .FirstOrDefaultAsync(x => x.Id == id && x.UserId == userId);
            if (ticket is null || !IsTicketVisibleToUser(ticket, DateTime.UtcNow))
                return Results.NotFound();
            if (string.IsNullOrWhiteSpace(request.Content))
                return Results.BadRequest(new { message = "回复内容不能为空" });
            if (request.Content.Trim().Length > InputLimits.TicketMessage)
                return Results.BadRequest(new { message = $"回复内容不能超过 {InputLimits.TicketMessage} 字" });

            var now = DateTime.UtcNow;
            var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(x => x.Id == userId);
            var previousStatus = ticket.Status;
            db.TicketMessages.Add(new TicketMessage
            {
                TicketId = ticket.Id,
                UserId = userId,
                SenderRole = "User",
                SenderName = user?.Name ?? "用户",
                Content = request.Content.Trim(),
                CreatedAt = now
            });

            if (previousStatus is TicketStatus.Closed or TicketStatus.Resolved)
            {
                ticket.Status = TicketStatus.Open;
                ticket.ResolvedAt = null;
                db.TicketStatusHistories.Add(new TicketStatusHistory
                {
                    TicketId = ticket.Id,
                    FromStatus = previousStatus,
                    ToStatus = TicketStatus.Open,
                    ChangedByRole = "User",
                    ChangedByName = user?.Name ?? "用户",
                    Note = "用户追加回复，工单重新打开",
                    CreatedAt = now
                });
            }
            ticket.UpdatedAt = now;

            var hasPendingNotice = await db.Notices.AnyAsync(x =>
                x.TargetScope == "Admin"
                && x.ReferenceType == "Ticket"
                && x.ReferenceId == ticket.Id
                && x.ProcessingStatus == "Pending");
            if (!hasPendingNotice)
            {
                db.Notices.Add(BuildAdminTaskNotice(
                    configuration,
                    "工单有新回复",
                    $"{user?.Name ?? "用户"} 回复了工单：{ticket.Subject}",
                    string.Join("\n", new[]
                    {
                        $"用户：{user?.Name ?? "用户"}（{user?.Email ?? "—"}）",
                        $"主题：{ticket.Subject}",
                        $"回复：{request.Content.Trim()}"
                    }),
                    "/tickets",
                    "Ticket",
                    ticket.Id,
                    ticket.Priority is TicketPriority.High or TicketPriority.Urgent ? NoticeLevel.Warning : NoticeLevel.Info));
            }

            await db.SaveChangesAsync();
            return Results.Ok(await BuildUserTicketDetailAsync(db, ticket));
        });

        account.MapPost("/tickets", async (CreateTicketRequest request, IConfiguration configuration, HttpContext context, AppDbContext db, ICacheService cache) =>
        {
            var userId = context.User.GetUserId();
            var ticketCooldown = Math.Max(0, configuration.GetValue<int?>("Support:TicketCooldownSeconds") ?? 60);
            var ticketCooldownKey = $"ticket:cooldown:{userId}";
            if (ticketCooldown > 0 && cache.TryGet<byte>(ticketCooldownKey, out _))
            {
                context.Response.Headers.RetryAfter = ticketCooldown.ToString();
                return Results.Json(new
                {
                    message = "工单提交过于频繁，请稍后再试",
                    retryAfterSeconds = ticketCooldown
                }, statusCode: StatusCodes.Status429TooManyRequests);
            }
            if (!TryParseTicketCategory(request.Category, out var category))
                return Results.BadRequest(new { message = "工单分类无效" });
            if (!TryParseTicketPriority(request.Priority, out var priority))
                return Results.BadRequest(new { message = "工单优先级无效" });
            if (string.IsNullOrWhiteSpace(request.Subject) || string.IsNullOrWhiteSpace(request.Content))
                return Results.BadRequest(new { message = "工单标题和内容不能为空" });
            if (request.Subject.Trim().Length > InputLimits.TicketSubject || request.Content.Trim().Length > InputLimits.TicketContent)
                return Results.BadRequest(new { message = $"工单标题不能超过 {InputLimits.TicketSubject} 字，内容不能超过 {InputLimits.TicketContent} 字" });

            Order? order = null;
            if (!string.IsNullOrWhiteSpace(request.OrderNo))
            {
                var normalizedOrderNo = request.OrderNo.Trim();
                order = await db.Orders.FirstOrDefaultAsync(x => x.OrderNo == normalizedOrderNo && x.UserId == userId);
                if (order is null)
                    return Results.BadRequest(new { message = "关联订单不存在" });
            }

            var applicant = await db.Users.AsNoTracking().FirstOrDefaultAsync(x => x.Id == userId);
            var ticket = new CustomerServiceTicket
            {
                UserId = userId,
                OrderId = order?.Id,
                Subject = request.Subject.Trim(),
                Category = category,
                Priority = priority,
                Status = TicketStatus.Open,
                Content = request.Content.Trim(),
                UpdatedAt = DateTime.UtcNow
            };
            db.CustomerServiceTickets.Add(ticket);
            await db.SaveChangesAsync();

            // Create ticket submission notice
            db.Notices.Add(new Notice
            {
                Kind = NoticeKind.System,
                UserId = userId,
                Title = "工单已提交",
                Summary = $"工单「{ticket.Subject}」已提交成功",
                Content = $"您的工单「{ticket.Subject}」已提交，客服将尽快处理。分类：{ticket.Category}。",
                Level = NoticeLevel.Info,
                TargetScope = "User",
                IsActive = true
            });
            db.Notices.Add(BuildAdminTaskNotice(
                configuration,
                "新的客服工单",
                $"{applicant?.Name ?? "用户"} 提交了工单：{ticket.Subject}",
                string.Join("\n", new[]
                {
                    $"用户：{applicant?.Name ?? "用户"}（{applicant?.Email ?? "—"}）",
                    $"主题：{ticket.Subject}",
                    $"分类：{ticket.Category}，优先级：{ticket.Priority}",
                    order is null ? string.Empty : $"关联订单：{order.OrderNo}",
                    $"内容：{ticket.Content}"
                }.Where(x => !string.IsNullOrWhiteSpace(x))),
                "/tickets",
                "Ticket",
                ticket.Id,
                priority is TicketPriority.High or TicketPriority.Urgent ? NoticeLevel.Warning : NoticeLevel.Info));
            await db.SaveChangesAsync();
            if (ticketCooldown > 0)
            {
                cache.Set(ticketCooldownKey, (byte)1, TimeSpan.FromSeconds(ticketCooldown));
            }

            var orderMap = order is null
                ? new Dictionary<int, OrderLinkInfo>()
                : await LoadOrderNumberMapAsync(db, new[] { order.Id });
            return Results.Ok(ToTicketDto(ticket, orderMap));
        });

        account.MapPost("/tickets/{id:int}/close", async (int id, HttpContext context, AppDbContext db) =>
        {
            var userId = context.User.GetUserId();
            var ticket = await db.CustomerServiceTickets
                .FirstOrDefaultAsync(x => x.Id == id && x.UserId == userId);
            if (ticket is null || !IsTicketVisibleToUser(ticket, DateTime.UtcNow))
                return Results.NotFound();

            if (ticket.Status != TicketStatus.Closed)
            {
                if (ticket.RefundRequestId.HasValue)
                {
                    var refundPending = await db.RefundRequests
                        .AnyAsync(x => x.Id == ticket.RefundRequestId.Value && x.Status == RefundStatus.Pending);
                    if (refundPending)
                        return Results.BadRequest(new { message = "退款申请处理中，暂不能关闭该工单" });
                }

                var now = DateTime.UtcNow;
                var previousStatus = ticket.Status;
                var operatorName = await GetOperatorNameAsync(db, context);
                ticket.Status = TicketStatus.Closed;
                ticket.ResolvedAt = now;
                ticket.UpdatedAt = now;
                db.TicketStatusHistories.Add(new TicketStatusHistory
                {
                    TicketId = ticket.Id,
                    FromStatus = previousStatus,
                    ToStatus = TicketStatus.Closed,
                    ChangedByRole = "User",
                    ChangedByName = operatorName,
                    Note = "用户关闭工单",
                    CreatedAt = now
                });
                await MarkAdminTaskProcessedAsync(db, "Ticket", ticket.Id, operatorName, "用户已自行关闭工单", ticket.ResolvedAt);
            }
            await db.SaveChangesAsync();

            var orderMap = ticket.OrderId.HasValue
                ? await LoadOrderNumberMapAsync(db, new[] { ticket.OrderId.Value })
                : new Dictionary<int, OrderLinkInfo>();
            return Results.Ok(ToTicketDto(ticket, orderMap));
        });

        account.MapGet("/refunds", async (HttpContext context, AppDbContext db) =>
        {
            var userId = context.User.GetUserId();
            var refunds = await db.RefundRequests
                .Where(x => x.UserId == userId)
                .OrderByDescending(x => x.CreatedAt)
                .ToListAsync();
            var orders = await LoadOrderNumberMapAsync(db, refunds.Select(r => r.OrderId));
            return Results.Ok(refunds.Select(refund => ToRefundDto(refund, orders)));
        });

        account.MapPost("/refunds", async (CreateRefundRequest request, IConfiguration configuration, HttpContext context, AppDbContext db, IOrderLock orderLock) =>
        {
            var userId = context.User.GetUserId();
            await using var refundGuard = await orderLock.AcquireAsync($"user:{userId}:payment", context.RequestAborted);
            if (string.IsNullOrWhiteSpace(request.OrderNo) || string.IsNullOrWhiteSpace(request.Reason))
                return Results.BadRequest(new { message = "订单号和退款原因不能为空" });
            if (request.Reason.Trim().Length > InputLimits.RefundReason || (request.Detail?.Trim().Length ?? 0) > InputLimits.RefundDetail)
                return Results.BadRequest(new { message = $"退款原因不能超过 {InputLimits.RefundReason} 字，说明不能超过 {InputLimits.RefundDetail} 字" });

            var orderNo = request.OrderNo.Trim();
            var order = await db.Orders.Include(x => x.Items).FirstOrDefaultAsync(x => x.OrderNo == orderNo && x.UserId == userId);
            if (order is null)
                return Results.NotFound();
            if (order.Status != OrderStatus.Paid)
                return Results.BadRequest(new { message = "仅已支付订单可发起退款" });
            if (await db.RefundRequests.AnyAsync(x => x.OrderId == order.Id))
                return Results.BadRequest(new { message = "该订单已提交退款申请" });

            var applicant = await db.Users.AsNoTracking().FirstOrDefaultAsync(x => x.Id == userId);
            if (applicant is null) return Results.NotFound();
            var refundMethod = await IsExternalRefundAsync(db, order.Id) ? RefundMethod.External : RefundMethod.Wallet;
            if (order.Type == OrderType.Recharge)
            {
                var creditStars = GetRechargeCreditStars(order);
                if (applicant.WalletBalance < creditStars)
                {
                    return Results.BadRequest(new
                    {
                        message = $"账户星币余额不足：当前 {applicant.WalletBalance:F2} 星币，退款需扣除 {creditStars:F2} 星币（充值赠送星币也需退回）"
                    });
                }
            }
            var checkInCoinRefund = order.Type == OrderType.Recharge
                ? 0m
                : Math.Clamp(order.CheckInCoinUsed, 0m, order.PayableAmount);
            var starRefund = order.Type == OrderType.Recharge
                ? GetRechargeCreditStars(order)
                : order.PayableAmount - checkInCoinRefund;
            var ticket = await GetOrCreateRefundTicketAsync(db, userId, order, request.Reason, request.Detail);
            var refund = new RefundRequest
            {
                UserId = userId,
                OrderId = order.Id,
                TicketId = ticket.Id,
                RefundMethod = refundMethod,
                Amount = starRefund,
                CheckInCoinAmount = checkInCoinRefund,
                RefundCny = refundMethod == RefundMethod.External
                    ? (order.Type == OrderType.Recharge ? order.PayableAmount : StarCurrency.ToCny(starRefund))
                    : 0m,
                Reason = request.Reason.Trim(),
                Detail = request.Detail?.Trim() ?? string.Empty,
                Status = RefundStatus.Pending,
                UpdatedAt = DateTime.UtcNow
            };
            db.RefundRequests.Add(refund);
            try
            {
                await db.SaveChangesAsync();
            }
            catch (DbUpdateException)
            {
                db.ChangeTracker.Clear();
                return Results.BadRequest(new { message = "该订单已提交退款申请" });
            }

            ticket.RefundRequestId = refund.Id;
            ticket.Category = TicketCategory.Refund;
            ticket.UpdatedAt = DateTime.UtcNow;
            await db.SaveChangesAsync();

            // Create refund submission notice
            db.Notices.Add(new Notice
            {
                Kind = NoticeKind.System,
                UserId = userId,
                Title = "退款申请已提交",
                Summary = $"订单退款申请已提交",
                Content = $"您的订单 {orderNo} 退款申请已提交，退款金额 ¥{refund.Amount:F2}，等待平台审核。原因：{refund.Reason}。",
                Level = NoticeLevel.Info,
                TargetScope = "User",
                IsActive = true
            });
            db.Notices.Add(BuildAdminTaskNotice(
                configuration,
                "新的退款申请",
                $"{applicant?.Name ?? "用户"} 申请退款 ¥{refund.Amount:F2}",
                string.Join("\n", new[]
                {
                    $"用户：{applicant?.Name ?? "用户"}（{applicant?.Email ?? "—"}）",
                    $"订单：{orderNo}",
                    $"金额：¥{refund.Amount:F2}",
                    $"原因：{refund.Reason}",
                    string.IsNullOrWhiteSpace(refund.Detail) ? string.Empty : $"说明：{refund.Detail}"
                }.Where(x => !string.IsNullOrWhiteSpace(x))),
                $"/refunds?orderNo={Uri.EscapeDataString(orderNo)}",
                "RefundRequest",
                refund.Id,
                NoticeLevel.Warning));
            await db.SaveChangesAsync();

            var orderMap = await LoadOrderNumberMapAsync(db, new[] { order.Id });
            return Results.Ok(ToRefundDto(refund, orderMap));
        });

        account.MapGet("/favorites", async (HttpContext context, AppDbContext db) =>
        {
            var userId = context.User.GetUserId();
            var vip = await GetActiveVipAsync(db, userId);
            var purchasedIds = await GetPurchasedResourceIdsAsync(db, userId);
            var now = DateTime.UtcNow;
            var items = await db.Favorites.Where(x => x.UserId == userId)
                .Join(db.Resources.Include(r => r.Category).Where(r => r.IsActive && r.PublishedAt <= now), f => f.ResourceItemId, r => r.Id, (_, r) => r)
                .ToListAsync();
            return Results.Ok(items.Select(x => ToResourceCardDto(
                x,
                false,
                true,
                GetInventoryAvailable(x),
                CalculatePriceForVip(x, vip),
                IsVipFree(x, vip),
                IsConsignment(x),
                purchasedIds.Contains(x.Id))));
        });

        account.MapGet("/favorite-bundles", async (HttpContext context, AppDbContext db) =>
        {
            var userId = context.User.GetUserId();
            var favoriteIds = await db.BundleFavorites
                .Where(x => x.UserId == userId)
                .OrderByDescending(x => x.CreatedAt)
                .Select(x => x.ResourceBundleId)
                .ToListAsync();
            if (favoriteIds.Count == 0) return Results.Ok(Array.Empty<object>());

            var bundles = await db.ResourceBundles.Where(x => x.IsActive && favoriteIds.Contains(x.Id)).ToListAsync();
            var byId = bundles.ToDictionary(x => x.Id);
            var payload = new List<object>();
            foreach (var bundleId in favoriteIds)
            {
                if (!byId.TryGetValue(bundleId, out var bundle)) continue;
                var quote = await GetBundleQuoteAsync(db, userId, bundle);
                if (quote.Resources.Count == 0) continue;
                payload.Add(ToBundleDto(
                    bundle,
                    false,
                    quote.Purchased,
                    quote.FullPrice,
                    CalculateBundleSavings(bundle, quote.FullPrice),
                    true,
                    quote.HasPurchasedResource,
                    quote.RemainingPrice,
                    quote.RemainingResources.Count,
                    quote.OwnedCount,
                    quote.VipFreeCount,
                    quote.ChargeableCount,
                    quote.VipFreeDeductedAmount));
            }
            return Results.Ok(payload);
        });

        account.MapGet("/notices", async (string? kind, bool? popupOnly, HttpContext context, AppDbContext db) =>
        {
            var userId = context.User.GetUserId();
            var user = await db.Users.FindAsync(userId);
            if (user is null) return Results.NotFound();

            var readNoticeIds = await db.UserNoticeReads.Where(x => x.UserId == userId).Select(x => x.NoticeId).ToListAsync();
            var isVip = await GetActiveVipAsync(db, userId) is not null;
            var adminAssured = context.User.HasClaim("admin_portal", "true");
            var query = VisibleNoticesQuery(db, userId, isVip, adminAssured);
            if (!string.IsNullOrWhiteSpace(kind))
            {
                var normalizedKind = kind.Trim().ToLowerInvariant();
                if (normalizedKind == "announcement" || normalizedKind == "announcements")
                    query = query.Where(x => x.Kind == NoticeKind.Announcement);
                else if (normalizedKind is "admin" or "admin-task" or "admin-tasks")
                    query = query.Where(x => x.TargetScope == "Admin");
                else if (normalizedKind == "system")
                    query = query.Where(x => x.Kind == NoticeKind.System && x.TargetScope != "Admin");
            }
            if (popupOnly == true)
                query = query.Where(x => x.Kind == NoticeKind.Announcement && x.IsPopup && x.PopupAt != null);

            var notices = await query.OrderByDescending(x => x.CreatedAt).ToListAsync();
            return Results.Ok(new
            {
                unreadCount = notices.Count(x => !readNoticeIds.Contains(x.Id)),
                isAdmin = adminAssured,
                items = notices.Select(x => ToNoticeDto(x, readNoticeIds.Contains(x.Id)))
            });
        });

        account.MapPost("/notices/{id:int}/read", async (int id, HttpContext context, AppDbContext db) =>
        {
            var userId = context.User.GetUserId();
            var notice = await db.Notices.FindAsync(id);
            if (notice is null || !notice.IsActive) return Results.NotFound();
            if (!await db.UserNoticeReads.AnyAsync(x => x.UserId == userId && x.NoticeId == id))
            {
                db.UserNoticeReads.Add(new UserNoticeRead { UserId = userId, NoticeId = id });
                await db.SaveChangesAsync();
            }
            return Results.Ok(new { success = true });
        });

        account.MapPost("/notices/read-all", async (string? kind, HttpContext context, AppDbContext db) =>
        {
            var userId = context.User.GetUserId();
            var user = await db.Users.FindAsync(userId);
            if (user is null) return Results.NotFound();
            var isVip = await GetActiveVipAsync(db, userId) is not null;
            var adminAssured = context.User.HasClaim("admin_portal", "true");
            var query = VisibleNoticesQuery(db, userId, isVip, adminAssured);
            if (!string.IsNullOrWhiteSpace(kind))
            {
                var normalizedKind = kind.Trim().ToLowerInvariant();
                if (normalizedKind == "announcement" || normalizedKind == "announcements")
                    query = query.Where(x => x.Kind == NoticeKind.Announcement);
                else if (normalizedKind is "admin" or "admin-task" or "admin-tasks")
                    query = query.Where(x => x.TargetScope == "Admin");
                else if (normalizedKind == "system")
                    query = query.Where(x => x.Kind == NoticeKind.System && x.TargetScope != "Admin");
            }
            var noticeIds = await query.Select(x => x.Id).ToListAsync();
            var readIds = await db.UserNoticeReads.Where(x => x.UserId == userId).Select(x => x.NoticeId).ToListAsync();
            var missing = noticeIds.Except(readIds).ToList();
            if (missing.Count > 0)
            {
                db.UserNoticeReads.AddRange(missing.Select(noticeId => new UserNoticeRead { UserId = userId, NoticeId = noticeId }));
                await db.SaveChangesAsync();
            }
            return Results.Ok(new { success = true, unreadCount = 0 });
        });

        account.MapPost("/change-password", [Authorize] async (
            ChangePasswordRequest request,
            HttpContext context,
            AppDbContext db,
            PasswordService passwordService) =>
        {
            var userId = context.User.GetUserId();
            var user = await db.Users.FindAsync(userId);
            if (user is null) return Results.NotFound();
            if (!passwordService.Verify(request.CurrentPassword, user.PasswordHash))
                return Results.BadRequest(new { message = "当前密码不正确" });
            var passwordError = PasswordPolicy.Validate(request.NewPassword);
            if (passwordError is not null)
                return Results.BadRequest(new { message = passwordError });

            user.PasswordHash = passwordService.Hash(request.NewPassword);
            user.TokenVersion += 1;
            await UserSessionRevocation.RevokeAllAsync(db, user.Id);
            await db.SaveChangesAsync();
            return Results.Ok(new { message = "密码已修改，请重新登录" });
        });

        account.MapGet("/sessions", [Authorize] async (HttpContext context, AppDbContext db) =>
        {
            var userId = context.User.GetUserId();
            var currentSessionId = int.TryParse(context.User.FindFirst("sid")?.Value, out var sid) ? sid : 0;
            var now = DateTime.UtcNow;
            var sessions = await db.UserSessions.AsNoTracking()
                .Where(session => session.UserId == userId
                    && !session.AdminPortal
                    && session.RevokedAt == null
                    && session.ExpiresAt > now)
                .OrderByDescending(session => session.LastUsedAt ?? session.CreatedAt)
                .Select(session => new
                {
                    session.Id,
                    session.CreatedAt,
                    session.LastUsedAt,
                    session.ExpiresAt,
                    session.IpAddress,
                    session.UserAgent
                })
                .ToListAsync(context.RequestAborted);

            return Results.Ok(sessions.Select(session => new
            {
                session.Id,
                session.CreatedAt,
                session.LastUsedAt,
                session.ExpiresAt,
                session.IpAddress,
                userAgent = TrimTo(session.UserAgent, 200),
                isCurrent = session.Id == currentSessionId
            }));
        });

        account.MapDelete("/sessions/{id:int}", [Authorize] async (int id, HttpContext context, AppDbContext db) =>
        {
            var userId = context.User.GetUserId();
            var currentSessionId = int.TryParse(context.User.FindFirst("sid")?.Value, out var sid) ? sid : 0;
            var session = await db.UserSessions.FirstOrDefaultAsync(
                item => item.Id == id && item.UserId == userId && !item.AdminPortal,
                context.RequestAborted);
            if (session is null) return Results.NotFound();
            if (!session.RevokedAt.HasValue)
            {
                session.RevokedAt = DateTime.UtcNow;
                await db.SaveChangesAsync(context.RequestAborted);
            }
            var isCurrent = session.Id == currentSessionId;
            if (isCurrent) AuthCookies.Clear(context, "user");
            return Results.Ok(new { success = true, current = isCurrent });
        });

        account.MapPost("/sessions/logout-others", [Authorize] async (HttpContext context, AppDbContext db) =>
        {
            var userId = context.User.GetUserId();
            if (!int.TryParse(context.User.FindFirst("sid")?.Value, out var currentSessionId))
            {
                return Results.BadRequest(new { message = "请重新登录后再管理登录设备" });
            }

            var revoked = await db.UserSessions
                .Where(session => session.UserId == userId
                    && !session.AdminPortal
                    && session.RevokedAt == null
                    && session.Id != currentSessionId)
                .ExecuteUpdateAsync(
                    setters => setters.SetProperty(session => session.RevokedAt, DateTime.UtcNow),
                    context.RequestAborted);
            return Results.Ok(new { revoked });
        });

        account.MapPost("/deactivate", [Authorize] async (
            DeactivateAccountRequest request,
            HttpContext context,
            AppDbContext db,
            PasswordService passwordService,
            IStorageService storage) =>
        {
            var userId = context.User.GetUserId();
            var user = await db.Users.FindAsync(userId);
            if (user is null) return Results.NotFound();

            if (!passwordService.Verify(request.Password, user.PasswordHash))
                return Results.BadRequest(new { message = "密码不正确" });
            if (!request.Confirm)
                return Results.BadRequest(new { message = "请确认注销账号" });
            if (user.WalletBalance > 0 || user.CheckInCoinBalance > 0)
                return Results.BadRequest(new { message = "星币或签到币仍有余额，请先消费或联系客服处理后再注销" });
            if (await db.Orders.AnyAsync(x => x.UserId == userId && x.Status == OrderStatus.Pending))
                return Results.BadRequest(new { message = "存在未完成的订单，请先处理后再注销" });
            if (await db.RefundRequests.AnyAsync(x => x.UserId == userId && x.Status == RefundStatus.Pending))
                return Results.BadRequest(new { message = "存在处理中的退款申请，请等待处理完成后再注销" });
            if (await db.CustomerServiceTickets.AnyAsync(x => x.UserId == userId && x.Status != TicketStatus.Resolved && x.Status != TicketStatus.Closed))
                return Results.BadRequest(new { message = "存在未关闭的工单，请处理后再注销" });

            var originalEmail = user.Email;
            await DeleteStoredFileAsync(storage, user.AvatarUrl, context.RequestAborted);
            await DeleteStoredFileAsync(storage, user.PendingAvatarUrl, context.RequestAborted);
            user.Name = "已注销用户";
            user.Email = $"deleted-{user.Id}-{Guid.NewGuid():N}@deleted.invalid";
            user.PasswordHash = passwordService.Hash(Guid.NewGuid().ToString("N"));
            user.AvatarUrl = string.Empty;
            user.TwoFactorEnabled = false;
            user.TwoFactorCode = string.Empty;
            user.FailedLoginAttempts = 0;
            user.LockedUntil = null;
            user.DisabledAt = DateTime.UtcNow;
            user.TokenVersion += 1;
            await UserSessionRevocation.RevokeAllAsync(db, user.Id);
            await UpsertRiskEventAsync(db, "AccountDeactivated", "Info", $"账号 {originalEmail} 已注销", "用户主动注销；账号已匿名化并禁用登录，交易记录按财务要求保留", "User", user.Id.ToString());
            await db.SaveChangesAsync();
            return Results.Ok(new { message = "账号已注销，所有登录状态已失效" });
        });

        account.MapPost("/avatar", [Authorize] async (
            HttpContext context,
            AppDbContext db,
            IStorageService storage,
            ImageProcessingService images) =>
        {
            var userId = context.User.GetUserId();
            var user = await db.Users.FindAsync(userId);
            if (user is null) return Results.NotFound();
            if (user.BannedAt.HasValue)
                return Results.BadRequest(new { message = "账号封禁期间不能修改头像" });

            var file = context.Request.Form.Files.GetFile("avatar");
            if (file is null || file.Length == 0)
                return Results.BadRequest(new { message = "请选择头像图片" });
            if (file.Length > ImageProcessingService.MaxAvatarBytes)
                return Results.BadRequest(new { message = "头像图片不能超过 5MB" });

            var ext = Path.GetExtension(file.FileName)?.ToLowerInvariant();
            if (ext != ".jpg" && ext != ".jpeg" && ext != ".png" && ext != ".webp")
                return Results.BadRequest(new { message = "仅支持 JPG、PNG、WebP 格式" });

            byte[] source;
            await using (var input = file.OpenReadStream())
            using (var buffer = new MemoryStream())
            {
                await input.CopyToAsync(buffer, context.RequestAborted);
                source = buffer.ToArray();
            }

            ProcessedImage processed;
            try
            {
                await using var processStream = new MemoryStream(source);
                processed = await images.ProcessAvatarAsync(processStream, context.RequestAborted);
            }
            catch (Exception exception) when (exception is not OperationCanceledException)
            {
                return Results.BadRequest(new { message = "图片无法解析或格式不受支持，请更换 JPG/PNG/WebP 图片" });
            }

            var hash = Convert.ToHexString(SHA256.HashData(source)).ToLowerInvariant();
            var blocked = await db.ImageHashBlocklist.AsNoTracking().FirstOrDefaultAsync(x => x.Hash == hash, context.RequestAborted);
            // Every custom avatar must be reviewed by an operator. The hash list
            // only adds context for the reviewer and never approves an image.
            var status = ModerationStatus.PendingReview;
            var reason = blocked is not null ? "命中历史违规图片，等待人工复核" : "等待人工审核";

            await using var processedStream = new MemoryStream(processed.Data);
            var avatarFolder = Convert.ToHexString(
                SHA256.HashData(Encoding.UTF8.GetBytes($"avatar:{userId}")))[..16].ToLowerInvariant();
            var stored = await storage.SaveAsync(processedStream, $"avatar{processed.Extension}", processed.ContentType, $"avatars/{avatarFolder}", context.RequestAborted);
            await DeleteStoredFileAsync(storage, user.PendingAvatarUrl, context.RequestAborted);

            user.PendingAvatarUrl = stored.Url;
            user.PendingAvatarHash = hash;
            user.AvatarReviewStatus = status;
            user.AvatarReviewReason = reason;
            user.AvatarSubmittedAt = DateTime.UtcNow;

            await db.SaveChangesAsync(context.RequestAborted);
            return Results.Ok(new
            {
                avatarUrl = user.AvatarUrl,
                pendingAvatarUrl = user.PendingAvatarUrl,
                avatarReviewStatus = status.ToString(),
                avatarReviewReason = reason,
                message = "头像已提交，审核通过前其他人仍会看到原头像"
            });
        });

    }

    private static string? StorageKeyFromPublicUrl(string? url)
    {
        if (string.IsNullOrWhiteSpace(url)) return null;
        var path = url;
        if (Uri.TryCreate(url, UriKind.Absolute, out var absolute)) path = absolute.AbsolutePath;
        const string prefix = "/uploads/";
        return path.StartsWith(prefix, StringComparison.OrdinalIgnoreCase)
            ? path[prefix.Length..]
            : null;
    }

    private static async Task DeleteStoredFileAsync(IStorageService storage, string? url, CancellationToken cancellationToken)
    {
        var key = StorageKeyFromPublicUrl(url);
        if (key is null) return;
        try
        {
            await storage.DeleteAsync(key, cancellationToken);
        }
        catch
        {
            // Best-effort cleanup; a failed delete must not break the user action.
        }
    }

    private static IQueryable<Notice> VisibleNoticesQuery(AppDbContext db, int userId, bool isVip, bool adminAssured)
        => db.Notices.Where(x => x.IsActive && (
            x.UserId == userId ||
            (x.UserId == null && (
                x.TargetScope == "All" ||
                (adminAssured && x.TargetScope == "Admin") ||
                (x.TargetScope == "Vip" && isVip)))));
}
