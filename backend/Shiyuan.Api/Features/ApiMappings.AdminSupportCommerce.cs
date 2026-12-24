using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using System.Text;
using Shiyuan.Api.Contracts;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Infrastructure;
using Shiyuan.Api.Platform.Growth;
using Shiyuan.Api.Platform.Notifications;
using Shiyuan.Api.Platform.Orders;
using Shiyuan.Api.Platform.Outbox;
using Shiyuan.Api.Platform.Payments;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static void MapAdminSupportCommerceApi(RouteGroupBuilder admin)
    {
        admin.MapGet("/orders", async (string? search, string? status, int? page, int? pageSize, AppDbContext db) =>
        {
            var safePageSize = Math.Clamp(pageSize ?? 20, 1, 100);
            var safePage = Math.Max(page ?? 1, 1);
            var query = db.Orders.AsNoTracking().Include(x => x.Items).AsQueryable();
            if (!string.IsNullOrWhiteSpace(search))
            {
                var keyword = search.Trim();
                query = query.Where(x => x.OrderNo.Contains(keyword) || x.Title.Contains(keyword));
            }
            if (!string.IsNullOrWhiteSpace(status) && Enum.TryParse<OrderStatus>(status, true, out var orderStatus))
                query = query.Where(x => x.Status == orderStatus);

            var total = await query.CountAsync();
            var totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)safePageSize));
            safePage = Math.Min(safePage, totalPages);
            var orders = await query.OrderByDescending(x => x.CreatedAt).ThenByDescending(x => x.Id)
                .Skip((safePage - 1) * safePageSize).Take(safePageSize).ToListAsync();
            var userIds = orders.Select(x => x.UserId).Distinct().ToList();
            var users = await db.Users.Where(x => userIds.Contains(x.Id)).ToDictionaryAsync(x => x.Id);
            return Results.Ok(new
            {
                items = orders.Select(order =>
                {
                    users.TryGetValue(order.UserId, out var user);
                    return ToOrderDto(order, null, user?.Name, user?.Email, true);
                }),
                total,
                page = safePage,
                pageSize = safePageSize,
                totalPages
            });
        });

        admin.MapGet("/orders/{orderNo}", async (string orderNo, AppDbContext db) =>
        {
            var order = await db.Orders.AsNoTracking().Include(x => x.Items).FirstOrDefaultAsync(x => x.OrderNo == orderNo);
            if (order is null) return Results.NotFound();
            var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(x => x.Id == order.UserId);
            return Results.Ok(ToOrderDto(order, null, user?.Name, user?.Email, true));
        });

        admin.MapPost("/orders/{orderNo}/cancel", async (string orderNo, HttpContext context, AppDbContext db, IOrderLock orderLock) =>
        {
            await using var guard = await orderLock.AcquireAsync($"order:{orderNo}", context.RequestAborted);
            var order = await db.Orders.Include(x => x.Items).FirstOrDefaultAsync(x => x.OrderNo == orderNo);
            if (order is null) return Results.NotFound();
            if (order.Status != OrderStatus.Pending)
                return Results.BadRequest(new { message = "仅待支付订单可以取消" });

            order.Status = OrderStatus.Cancelled;
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "OrderCancelledByAdmin", "Order", order.Id.ToString(), $"管理员取消订单：{order.OrderNo}，金额={order.PayableAmount}");
            return Results.Ok(new { order.OrderNo, order.Status });
        });

        admin.MapPost("/orders/{orderNo}/refund", async (string orderNo, AdminQuickRefundOrderRequest request, HttpContext context, AppDbContext db, IOrderLock orderLock, IEventBus events, UserGrowthService growthService, IYipayRefundService yipayRefund) =>
        {
            await using var orderGuard = await orderLock.AcquireAsync($"order:{orderNo}", context.RequestAborted);
            var order = await db.Orders.Include(x => x.Items).FirstOrDefaultAsync(x => x.OrderNo == orderNo);
            if (order is null) return Results.NotFound();
            if (order.Status == OrderStatus.Refunded)
                return Results.BadRequest(new { message = "该订单已退款" });
            if (order.Status != OrderStatus.Paid)
                return Results.BadRequest(new { message = "仅已支付订单可以退款" });

            await using var transaction = await db.Database.BeginTransactionAsync(context.RequestAborted);
            if (db.Database.IsNpgsql())
            {
                var lockKey = $"payment:user:{order.UserId}";
                await db.Database.ExecuteSqlInterpolatedAsync(
                    $"SELECT pg_advisory_xact_lock(hashtextextended({lockKey}, 0))",
                    context.RequestAborted);
            }

            var idempotencyKey = $"order:{order.Id}:admin-refund";
            if (await db.WalletTransactions.AnyAsync(x => x.IdempotencyKey == idempotencyKey, context.RequestAborted))
            {
                await transaction.RollbackAsync(context.RequestAborted);
                return Results.BadRequest(new { message = "该订单已退款" });
            }

            var now = DateTime.UtcNow;
            var adminNote = request.AdminNote?.Trim() ?? string.Empty;

            // External payments are refunded by the provider. Quick refund must
            // never credit the star wallet for them; it only opens the external
            // refund record so an operator can register the provider reference.
            if (await IsExternalRefundAsync(db, order.Id))
            {
                var existingRefund = await db.RefundRequests
                    .FirstOrDefaultAsync(x => x.OrderId == order.Id, context.RequestAborted);
                var user = await db.Users.FindAsync(new object?[] { order.UserId }, context.RequestAborted);
                if (user is null)
                {
                    await transaction.RollbackAsync(context.RequestAborted);
                    return Results.BadRequest(new { message = "订单关联用户不存在" });
                }
                if (order.Type == OrderType.Recharge)
                {
                    var creditStars = GetRechargeCreditStars(order);
                    if (user.WalletBalance < creditStars)
                    {
                        await transaction.RollbackAsync(context.RequestAborted);
                        return Results.BadRequest(new
                        {
                            message = $"账户星币余额不足：当前 {user.WalletBalance:F2} 星币，退款需扣除 {creditStars:F2} 星币（充值赠送星币也需退回）"
                        });
                    }
                }
                if (existingRefund is not null && existingRefund.Status != RefundStatus.Pending)
                {
                    await transaction.RollbackAsync(context.RequestAborted);
                    if (existingRefund.Status is RefundStatus.AwaitingExternalRefund
                        or RefundStatus.ExternalRefundFailed
                        or RefundStatus.ExternalRefunded)
                    {
                        return Results.Ok(new
                        {
                            order.OrderNo,
                            status = existingRefund.Status.ToString(),
                            refundId = existingRefund.Id,
                            amount = existingRefund.Amount,
                            refundCny = existingRefund.RefundCny,
                            balance = user?.WalletBalance ?? 0m,
                            message = existingRefund.Status == RefundStatus.ExternalRefunded
                                ? "该订单已完成外部退款"
                                : "该订单已进入外部退款流程"
                        });
                    }

                    return Results.BadRequest(new { message = "该订单已有退款记录，请在退款管理中处理" });
                }

                var externalRefund = existingRefund ?? new RefundRequest
                {
                    UserId = order.UserId,
                    OrderId = order.Id,
                    Amount = order.PayableAmount,
                    Reason = string.IsNullOrWhiteSpace(request.Reason) ? "后台快捷退款" : request.Reason.Trim(),
                    Detail = $"后台订单管理快捷退款，订单 {order.OrderNo}",
                    CreatedAt = now
                };
                if (existingRefund is null)
                {
                    db.RefundRequests.Add(externalRefund);
                }

                var refundStars = order.Type == OrderType.Recharge
                    ? GetRechargeCreditStars(order)
                    : order.PayableAmount - order.CheckInCoinUsed;
                var refundCheckIn = order.Type == OrderType.Recharge ? 0m : order.CheckInCoinUsed;
                externalRefund.RefundMethod = RefundMethod.External;
                externalRefund.Amount = refundStars;
                externalRefund.CheckInCoinAmount = refundCheckIn;
                externalRefund.RefundCny = order.Type == OrderType.Recharge
                    ? order.PayableAmount
                    : StarCurrency.ToCny(refundStars);
                externalRefund.Status = RefundStatus.AwaitingExternalRefund;
                externalRefund.AdminNote = adminNote;
                externalRefund.UpdatedAt = now;
                externalRefund.ProcessedAt = now;

                if (externalRefund.TicketId.HasValue)
                {
                    var ticket = await db.CustomerServiceTickets.FindAsync(new object?[] { externalRefund.TicketId.Value }, context.RequestAborted);
                    if (ticket is not null)
                    {
                        ticket.Status = TicketStatus.Processing;
                        ticket.AdminReply = string.IsNullOrWhiteSpace(adminNote) ? "退款已批准，等待外部退款处理" : adminNote;
                        ticket.UpdatedAt = now;
                    }
                }

                db.Notices.Add(new Notice
                {
                    Kind = NoticeKind.System,
                    UserId = order.UserId,
                    Title = "退款已批准",
                    Summary = "等待原支付渠道退款",
                    Content = $"订单 {order.OrderNo} 的退款申请已批准，系统正在等待原支付渠道处理，到账时间以支付平台为准。",
                    Level = NoticeLevel.Info,
                    TargetScope = "User",
                    IsActive = true
                });

                await WriteAuditLogAsync(
                    db,
                    context,
                    "OrderRefundApprovedExternalPending",
                    "Order",
                    order.Id.ToString(),
                    $"后台快捷退款（外部支付）：订单 {order.OrderNo}，金额 {externalRefund.RefundCny:F2} CNY，备注：{adminNote}");
                await db.SaveChangesAsync(context.RequestAborted);
                await transaction.CommitAsync(context.RequestAborted);
                await transaction.DisposeAsync();
                db.ChangeTracker.Clear();

                var quickOrderNo = order.OrderNo;
                var quickRefundId = externalRefund.Id;
                var quickAmount = externalRefund.Amount;
                var quickCny = externalRefund.RefundCny;
                var quickBalance = user?.WalletBalance ?? 0m;

                var execution = await TryExecuteYipayRefundAsync(
                    db, externalRefund, quickOrderNo, yipayRefund, CancellationToken.None);
                if (execution.Attempted && execution.Success)
                {
                    await MarkExternalRefundProviderSucceededAsync(
                        db, quickRefundId, execution.ProviderRefundNo,
                        $"[渠道已退款] {execution.Message}", CancellationToken.None);
                    var completion = await CompleteExternalRefundAsync(
                        db, context, orderLock, growthService, quickRefundId,
                        execution.ProviderRefundNo, $"[自动退款] {execution.Message}",
                        CancellationToken.None);
                    if (!completion.Success)
                    {
                        return Results.BadRequest(new { message = completion.ErrorMessage });
                    }
                }
                else if (execution.Attempted)
                {
                    var failedNote = execution.OutcomeUnknown
                        ? $"[自动退款结果未知] {execution.Message}；请先在渠道后台核实，避免重复退款"
                        : $"[自动退款失败] {execution.Message}";
                    await MarkExternalRefundFailedAsync(
                        db, context, orderLock, quickRefundId, failedNote, CancellationToken.None);
                }

                var latest = await db.RefundRequests.AsNoTracking()
                    .FirstAsync(x => x.Id == quickRefundId, CancellationToken.None);
                return Results.Ok(new
                {
                    orderNo = quickOrderNo,
                    status = latest.Status.ToString(),
                    refundId = quickRefundId,
                    amount = quickAmount,
                    refundCny = quickCny,
                    balance = quickBalance,
                    message = latest.Status switch
                    {
                        RefundStatus.ExternalRefunded => "渠道退款成功，权益已撤销",
                        RefundStatus.ExternalRefundFailed => "渠道退款失败，可在退款管理中重试或手动登记",
                        _ => "已登记外部退款，等待渠道退款"
                    }
                });
            }
            var refund = await db.RefundRequests
                .Where(x => x.OrderId == order.Id && x.Status == RefundStatus.Pending)
                .OrderByDescending(x => x.CreatedAt)
                .FirstOrDefaultAsync(context.RequestAborted);
            if (refund is null)
            {
                refund = new RefundRequest
                {
                    UserId = order.UserId,
                    OrderId = order.Id,
                    Amount = order.PayableAmount,
                    Reason = string.IsNullOrWhiteSpace(request.Reason) ? "后台快捷退款" : request.Reason.Trim(),
                    Detail = $"后台订单管理快捷退款，订单 {order.OrderNo}",
                    CreatedAt = now
                };
                db.RefundRequests.Add(refund);
            }

            refund.Status = RefundStatus.Approved;
            refund.Amount = order.PayableAmount - order.CheckInCoinUsed;
            refund.CheckInCoinAmount = order.CheckInCoinUsed;
            refund.AdminNote = adminNote;
            refund.UpdatedAt = now;
            refund.ProcessedAt = now;

            var result = await ApplyApprovedRefundAsync(db, refund, growthService);
            if (!result.Success)
            {
                await transaction.RollbackAsync(context.RequestAborted);
                return Results.BadRequest(new { message = result.ErrorMessage });
            }

            db.WalletTransactions.Add(new WalletTransaction
            {
                UserId = order.UserId,
                Amount = refund.Amount,
                BalanceAfter = result.BalanceAfter,
                CheckInCoinAmount = result.CheckInCoinAmount,
                CheckInCoinBalanceAfter = result.CheckInCoinBalanceAfter,
                Type = WalletTransactionType.Refund,
                ReferenceType = "Refund",
                ReferenceId = order.Id.ToString(),
                ReferenceNo = order.OrderNo,
                IdempotencyKey = idempotencyKey,
                Note = string.IsNullOrWhiteSpace(adminNote) ? $"后台快捷退款订单 {order.OrderNo}" : $"后台快捷退款订单 {order.OrderNo}；{adminNote}"
            });

            await events.PublishAsync(
                NotificationEventTypes.RefundApproved,
                new RefundApprovedNotification(order.UserId, order.OrderNo, refund.Amount, refund.CheckInCoinAmount),
                context.RequestAborted);

            await WriteAuditLogAsync(
                db,
                context,
                "OrderRefundedByAdmin",
                "Order",
                order.Id.ToString(),
                $"后台快捷退款：订单 {order.OrderNo}，金额 {refund.Amount:F2}，备注：{adminNote}");

            try
            {
                await db.SaveChangesAsync(context.RequestAborted);
                await transaction.CommitAsync(context.RequestAborted);
            }
            catch (DbUpdateException)
            {
                await transaction.RollbackAsync(context.RequestAborted);
                return Results.BadRequest(new { message = "退款状态已变化，请刷新后重试" });
            }

            return Results.Ok(new
            {
                order.OrderNo,
                status = order.Status.ToString(),
                refundId = refund.Id,
                amount = refund.Amount,
                balance = result.BalanceAfter
            });
        });

        admin.MapGet("/outbox", async (string? search, string? status, int? page, int? pageSize, AppDbContext db) =>
        {
            var query = db.OutboxMessages.AsNoTracking().AsQueryable();
            if (!string.IsNullOrWhiteSpace(search))
            {
                var keyword = search.Trim();
                if (Guid.TryParse(keyword, out var eventId))
                    query = query.Where(x => x.EventType.Contains(keyword) || x.LastError.Contains(keyword) || x.EventId == eventId);
                else
                    query = query.Where(x => x.EventType.Contains(keyword) || x.LastError.Contains(keyword));
            }
            if (!string.IsNullOrWhiteSpace(status))
            {
                var normalized = status.Trim().ToLowerInvariant();
                query = query.Where(x => x.Status.ToLower() == normalized);
            }
            var ordered = query.OrderByDescending(x => x.Id);
            if (!page.HasValue && !pageSize.HasValue)
            {
                var legacyMessages = await ordered.Take(100).Select(x => new
                {
                    x.Id,
                    x.EventId,
                    x.EventType,
                    x.Status,
                    x.RetryCount,
                    x.NextRetryAt,
                    x.LastError,
                    x.CreatedAt,
                    x.ProcessedAt
                }).ToListAsync();
                return Results.Ok(legacyMessages);
            }

            var safePageSize = Math.Clamp(pageSize ?? 20, 1, 100);
            var safePage = Math.Max(page ?? 1, 1);
            var total = await query.CountAsync();
            var totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)safePageSize));
            safePage = Math.Min(safePage, totalPages);
            var items = await ordered.Skip((safePage - 1) * safePageSize).Take(safePageSize).Select(x => new
            {
                x.Id,
                x.EventId,
                x.EventType,
                x.Status,
                x.RetryCount,
                x.NextRetryAt,
                x.LastError,
                x.CreatedAt,
                x.ProcessedAt
            }).ToListAsync();
            return Results.Ok(new { items, total, page = safePage, pageSize = safePageSize, totalPages });
        });

        admin.MapPost("/outbox/{id:int}/retry", async (int id, HttpContext context, AppDbContext db) =>
        {
            var message = await db.OutboxMessages.FirstOrDefaultAsync(x => x.Id == id);
            if (message is null) return Results.NotFound();
            if (string.Equals(message.Status, "Processed", StringComparison.OrdinalIgnoreCase))
                return Results.BadRequest(new { message = "已处理的消息不能重试" });
            message.Status = "Pending";
            message.RetryCount = 0;
            message.NextRetryAt = DateTime.UtcNow;
            message.LockedUntil = null;
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "OutboxRetried", "OutboxMessage", message.Id.ToString(), $"手动重试 Outbox 消息 #{message.Id}（{message.EventType}），原重试次数={message.RetryCount}");
            return Results.Ok(new { message.Id, message.Status, message.NextRetryAt });
        });

        admin.MapPost("/outbox/retry-failed", async (HttpContext context, AppDbContext db) =>
        {
            var failed = await db.OutboxMessages.Where(x => x.Status == "Failed" || x.Status == "Dead").ToListAsync();
            foreach (var message in failed)
            {
                message.Status = "Pending";
                message.RetryCount = 0;
                message.NextRetryAt = DateTime.UtcNow;
                message.LockedUntil = null;
            }
            if (failed.Count > 0) await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "OutboxFailedRetried", "OutboxMessage", "batch", $"批量重试失败 Outbox 消息 {failed.Count} 条");
            return Results.Ok(new { retried = failed.Count });
        });

        admin.MapGet("/tickets", async (string? search, string? status, int? page, int? pageSize, AppDbContext db) =>
        {
            var safePageSize = Math.Clamp(pageSize ?? 20, 1, 100);
            var safePage = Math.Max(page ?? 1, 1);
            var query = db.CustomerServiceTickets.AsNoTracking().AsQueryable();
            if (!string.IsNullOrWhiteSpace(search))
            {
                var keyword = search.Trim();
                query = query.Where(x => x.Subject.Contains(keyword) || x.Content.Contains(keyword));
            }
            if (!string.IsNullOrWhiteSpace(status) && Enum.TryParse<TicketStatus>(status, true, out var ticketStatus))
                query = query.Where(x => x.Status == ticketStatus);

            var total = await query.CountAsync();
            var totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)safePageSize));
            safePage = Math.Min(safePage, totalPages);
            var tickets = await query.OrderByDescending(x => x.CreatedAt).ThenByDescending(x => x.Id)
                .Skip((safePage - 1) * safePageSize).Take(safePageSize).ToListAsync();
            var orderMap = await LoadOrderNumberMapAsync(db, tickets.Where(x => x.OrderId.HasValue).Select(x => x.OrderId!.Value));
            return Results.Ok(new
            {
                items = tickets.Select(ticket => ToTicketDto(ticket, orderMap)),
                total,
                page = safePage,
                pageSize = safePageSize,
                totalPages
            });
        });

        admin.MapGet("/tickets/{id:int}", async (int id, AppDbContext db) =>
        {
            var ticket = await db.CustomerServiceTickets.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id);
            if (ticket is null) return Results.NotFound();
            return Results.Ok(await BuildAdminTicketDetailAsync(db, ticket));
        });

        admin.MapGet("/tickets/{id:int}/resource", async (int id, AppDbContext db, CancellationToken cancellationToken) =>
        {
            var ticket = await db.CustomerServiceTickets.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id, cancellationToken);
            if (ticket is null) return Results.NotFound();
            var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(x => x.Id == ticket.UserId, cancellationToken);
            Order? order = null;
            if (ticket.OrderId.HasValue)
            {
                order = await db.Orders.AsNoTracking()
                    .Include(x => x.Items)
                    .FirstOrDefaultAsync(x => x.Id == ticket.OrderId.Value && x.UserId == ticket.UserId, cancellationToken);
            }

            var resourceId = order?.Items.Where(x => x.ResourceItemId.HasValue).Select(x => x.ResourceItemId!.Value).FirstOrDefault();
            if (resourceId is null or 0)
            {
                return Results.Ok(new
                {
                    ticketId = ticket.Id,
                    user = user is null ? null : new { user.Id, user.Name, user.Email },
                    order = order is null ? null : new
                    {
                        order.Id,
                        order.OrderNo,
                        order.Type,
                        order.Status,
                        order.Title,
                        order.OriginalAmount,
                        order.DiscountAmount,
                        order.PayableAmount,
                        order.CreatedAt,
                        order.PaidAt,
                        items = order.Items.Select(item => new { item.Id, item.ResourceItemId, item.MembershipPlanId, item.SnapshotTitle, item.Price, item.Quantity })
                    },
                    resource = (object?)null,
                    delivery = (object?)null,
                    purchased = false,
                    message = "该工单未关联资源订单"
                });
            }

            var resource = await db.Resources.AsNoTracking()
                .Include(x => x.Category)
                .FirstOrDefaultAsync(x => x.Id == resourceId.Value, cancellationToken);
            var grant = await db.ResourceDeliveryGrants.AsNoTracking()
                .FirstOrDefaultAsync(x => x.UserId == ticket.UserId && x.ResourceItemId == resourceId.Value, cancellationToken);
            var purchased = await db.Orders.AnyAsync(
                x => x.UserId == ticket.UserId
                    && x.Status == OrderStatus.Paid
                    && x.Items.Any(item => item.ResourceItemId == resourceId.Value),
                cancellationToken);
            var paidOrders = await db.Orders.AsNoTracking()
                .Where(x => x.UserId == ticket.UserId && x.Status == OrderStatus.Paid)
                .Include(x => x.Items)
                .Where(x => x.Items.Any(item => item.ResourceItemId == resourceId.Value))
                .OrderByDescending(x => x.PaidAt)
                .ToListAsync(cancellationToken);

            return Results.Ok(new
            {
                ticketId = ticket.Id,
                user = user is null ? null : new { user.Id, user.Name, user.Email },
                order = order is null ? null : new
                {
                    order.Id,
                    order.OrderNo,
                    order.Type,
                    order.Status,
                    order.Title,
                    order.OriginalAmount,
                    order.DiscountAmount,
                    order.PayableAmount,
                    order.CreatedAt,
                    order.PaidAt,
                    items = order.Items.Select(item => new { item.Id, item.ResourceItemId, item.MembershipPlanId, item.SnapshotTitle, item.Price, item.Quantity })
                },
                resource = resource is null ? null : new
                {
                    resource.Id,
                    resource.Title,
                    resource.Slug,
                    resource.Summary,
                    resource.CoverImage,
                    CategoryName = resource.Category?.Name,
                    resource.Price,
                    resource.MemberPrice,
                    resource.IsActive,
                    resource.Sales,
                    inventoryAvailable = GetInventoryAvailable(resource),
                    resource.Tags,
                    resource.CreatedAt
                },
                delivery = grant is null ? null : new
                {
                    grant.Id,
                    grant.RemainingOpenCount,
                    grant.ExpiresAt,
                    grant.LastOpenedAt,
                    grant.ReissueCount,
                    grant.GraceUntil,
                    grant.IsActive,
                    status = GetDeliveryStatus(grant)
                },
                purchased,
                paidOrderCount = paidOrders.Count,
                lastPaidAt = paidOrders.FirstOrDefault()?.PaidAt,
                message = resource is null ? "关联资源不存在或已删除" : null
            });
        });

        admin.MapPut("/tickets/{id:int}", async (int id, AdminUpdateTicketRequest request, HttpContext context, AppDbContext db, IEventBus events) =>
        {
            var ticket = await db.CustomerServiceTickets.FindAsync(id);
            if (ticket is null) return Results.NotFound();
            if (!TryParseTicketStatus(request.Status, out var status))
                return Results.BadRequest(new { message = "工单状态无效" });
            if (!TryParseTicketPriority(request.Priority, out var priority))
                return Results.BadRequest(new { message = "工单优先级无效" });

            var previousStatus = ticket.Status;
            var previousReply = ticket.AdminReply;
            var now = DateTime.UtcNow;
            var operatorName = await GetOperatorNameAsync(db, context);
            ticket.Status = status;
            ticket.Priority = priority;
            ticket.Assignee = request.Assignee?.Trim() ?? string.Empty;
            ticket.AdminReply = request.AdminReply?.Trim() ?? string.Empty;
            ticket.UpdatedAt = now;
            if (status == TicketStatus.Closed)
                ticket.ResolvedAt = now;
            else if (status == TicketStatus.Resolved)
                ticket.ResolvedAt ??= now;
            else
                ticket.ResolvedAt = null;

            if (!string.IsNullOrWhiteSpace(ticket.AdminReply)
                && !string.Equals(previousReply, ticket.AdminReply, StringComparison.Ordinal))
            {
                ticket.FirstRespondedAt ??= now;
                ticket.HandledAt ??= now;
                db.TicketMessages.Add(new TicketMessage
                {
                    TicketId = ticket.Id,
                    UserId = context.User.GetUserId(),
                    SenderRole = "Admin",
                    SenderName = operatorName,
                    Content = ticket.AdminReply,
                    CreatedAt = now
                });
            }

            if (previousStatus != status)
            {
                ticket.HandledAt ??= now;
                db.TicketStatusHistories.Add(new TicketStatusHistory
                {
                    TicketId = ticket.Id,
                    FromStatus = previousStatus,
                    ToStatus = status,
                    ChangedByRole = "Admin",
                    ChangedByName = operatorName,
                    Note = string.IsNullOrWhiteSpace(ticket.AdminReply) ? $"工单状态变更为 {TicketStatusText(status)}" : $"工单状态变更为 {TicketStatusText(status)}；回复：{ticket.AdminReply}",
                    CreatedAt = now
                });
            }

            var ticketOrderNo = ticket.OrderId.HasValue
                ? await db.Orders.Where(x => x.Id == ticket.OrderId.Value).Select(x => x.OrderNo).FirstOrDefaultAsync() ?? string.Empty
                : string.Empty;
            await events.PublishAsync(
                NotificationEventTypes.TicketReplied,
                new TicketRepliedNotification(ticket.UserId, ticketOrderNo, ticket.Subject),
                context.RequestAborted);
            if (status is TicketStatus.Resolved or TicketStatus.Closed || !string.IsNullOrWhiteSpace(ticket.AdminReply))
            {
                await MarkAdminTaskProcessedAsync(
                    db,
                    "Ticket",
                    ticket.Id,
                    operatorName,
                    $"状态：{TicketStatusText(ticket.Status)}；回复：{(string.IsNullOrWhiteSpace(ticket.AdminReply) ? "无" : ticket.AdminReply)}",
                    now);
            }
            await db.SaveChangesAsync();

            var orderMap = await LoadOrderNumberMapAsync(db, ticket.OrderId.HasValue ? new[] { ticket.OrderId.Value } : Array.Empty<int>());
            return Results.Ok(ToTicketDto(ticket, orderMap));
        });

        admin.MapGet("/refunds", async (string? status, string? orderNo, int? page, int? pageSize, AppDbContext db) =>
        {
            var safePageSize = Math.Clamp(pageSize ?? 20, 1, 100);
            var safePage = Math.Max(page ?? 1, 1);
            var query = db.RefundRequests.AsNoTracking().AsQueryable();
            if (!string.IsNullOrWhiteSpace(status) && Enum.TryParse<RefundStatus>(status, true, out var refundStatus))
                query = query.Where(x => x.Status == refundStatus);
            if (!string.IsNullOrWhiteSpace(orderNo))
            {
                var keyword = orderNo.Trim();
                query = query.Where(x => db.Orders.Any(o => o.Id == x.OrderId && o.OrderNo.Contains(keyword)));
            }

            var total = await query.CountAsync();
            var totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)safePageSize));
            safePage = Math.Min(safePage, totalPages);
            var refunds = await query.OrderByDescending(x => x.CreatedAt).ThenByDescending(x => x.Id)
                .Skip((safePage - 1) * safePageSize).Take(safePageSize).ToListAsync();
            var orderMap = await LoadOrderNumberMapAsync(db, refunds.Select(x => x.OrderId));
            return Results.Ok(new
            {
                items = refunds.Select(refund => ToRefundDto(refund, orderMap)),
                total,
                page = safePage,
                pageSize = safePageSize,
                totalPages
            });
        });

        admin.MapGet("/refunds/{id:int}/related", async (int id, AppDbContext db) =>
        {
            var refund = await db.RefundRequests.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id);
            if (refund is null) return Results.NotFound();
            var order = await db.Orders.AsNoTracking().Include(x => x.Items).FirstOrDefaultAsync(x => x.Id == refund.OrderId);
            if (order is null)
                return Results.Ok(new { refundId = id, order = (object?)null, resources = Array.Empty<object>() });

            var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(x => x.Id == order.UserId);
            var resourceIds = order.Items.Where(x => x.ResourceItemId.HasValue).Select(x => x.ResourceItemId!.Value).Distinct().ToArray();
            var resources = await db.Resources.AsNoTracking().Include(x => x.Category)
                .Where(x => resourceIds.Contains(x.Id))
                .ToListAsync();
            return Results.Ok(new
            {
                refundId = id,
                order = ToOrderDto(order, null, user?.Name, user?.Email, true),
                resources = resources.Select(resource => new
                {
                    resource.Id,
                    resource.Title,
                    resource.Slug,
                    resource.Summary,
                    resource.Price,
                    resource.MemberPrice,
                    resource.CoverImage,
                    resource.Sales,
                    inventoryAvailable = GetInventoryAvailable(resource),
                    resource.IsActive,
                    category = resource.Category == null ? null : resource.Category.Name
                })
            });
        });

        admin.MapPut("/refunds/{id:int}", async (int id, AdminReviewRefundRequest request, HttpContext context, AppDbContext db, IOrderLock orderLock, IEventBus events, UserGrowthService growthService, IYipayRefundService yipayRefund) =>
        {
            var refund = await db.RefundRequests.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id);
            if (refund is null) return Results.NotFound();
            if (!TryParseRefundStatus(request.Status, out var status))
                return Results.BadRequest(new { message = "退款状态无效" });
            if (status != RefundStatus.Approved && status != RefundStatus.Rejected)
                return Results.BadRequest(new { message = "退款审批仅支持通过或拒绝" });
            if (refund.Status == status && (status == RefundStatus.Approved || status == RefundStatus.Rejected))
            {
                var existingOrderMap = await LoadOrderNumberMapAsync(db, new[] { refund.OrderId });
                return Results.Ok(ToRefundDto(refund, existingOrderMap));
            }
            if (refund.Status != RefundStatus.Pending)
                return Results.BadRequest(new { message = "该退款已进入处理流程" });

            var refundMethod = refund.RefundMethod;
            if (refundMethod == RefundMethod.Wallet && await IsExternalRefundAsync(db, refund.OrderId))
            {
                refundMethod = RefundMethod.External;
            }
            var effectiveStatus = status == RefundStatus.Approved && refundMethod == RefundMethod.External
                ? RefundStatus.AwaitingExternalRefund
                : status;
            var refundCny = refundMethod == RefundMethod.External
                ? (refund.RefundCny > 0m ? refund.RefundCny : StarCurrency.ToCny(refund.Amount))
                : 0m;
            var refundStars = refund.Amount;
            var refundCheckIn = refund.CheckInCoinAmount;
            var reviewOrder = await db.Orders.AsNoTracking()
                .FirstOrDefaultAsync(x => x.Id == refund.OrderId, context.RequestAborted);
            if (reviewOrder?.Type == OrderType.Recharge)
            {
                refundStars = GetRechargeCreditStars(reviewOrder);
                refundCheckIn = 0m;
                refundCny = reviewOrder.PayableAmount;
                if (refundMethod == RefundMethod.External)
                {
                    var balance = await db.Users.AsNoTracking()
                        .Where(x => x.Id == refund.UserId)
                        .Select(x => (decimal?)x.WalletBalance)
                        .FirstOrDefaultAsync(context.RequestAborted);
                    if (!balance.HasValue) return Results.BadRequest(new { message = "退款关联用户不存在" });
                    if (balance.Value < refundStars)
                    {
                        return Results.BadRequest(new
                        {
                            message = $"账户星币余额不足：当前 {balance.Value:F2} 星币，退款需扣除 {refundStars:F2} 星币（充值赠送星币也需退回）"
                        });
                    }
                }
            }
            refund.Amount = refundStars;
            refund.CheckInCoinAmount = refundCheckIn;
            refund.RefundCny = refundCny;

            await using var orderGuard = await orderLock.AcquireAsync($"user:{refund.UserId}:payment", context.RequestAborted);
            await using var transaction = await db.Database.BeginTransactionAsync(context.RequestAborted);

            if (db.Database.IsNpgsql())
            {
                var lockKey = $"payment:user:{refund.UserId}";
                await db.Database.ExecuteSqlInterpolatedAsync(
                    $"SELECT pg_advisory_xact_lock(hashtextextended({lockKey}, 0))",
                    context.RequestAborted);
            }

            var now = DateTime.UtcNow;
            var adminNote = request.AdminNote?.Trim() ?? string.Empty;
            var claimed = await db.RefundRequests
                .Where(x => x.Id == id && x.Status == RefundStatus.Pending)
                .ExecuteUpdateAsync(setters => setters
                    .SetProperty(x => x.Status, effectiveStatus)
                    .SetProperty(x => x.RefundMethod, refundMethod)
                    .SetProperty(x => x.Amount, refundStars)
                    .SetProperty(x => x.CheckInCoinAmount, refundCheckIn)
                    .SetProperty(x => x.RefundCny, refundCny)
                    .SetProperty(x => x.AdminNote, adminNote)
                    .SetProperty(x => x.UpdatedAt, now)
                    .SetProperty(x => x.ProcessedAt, now), context.RequestAborted);

            if (claimed == 0)
            {
                await transaction.RollbackAsync(context.RequestAborted);
                var current = await db.RefundRequests.AsNoTracking().FirstAsync(x => x.Id == id, context.RequestAborted);
                if (current.Status == effectiveStatus)
                {
                    var currentOrderMap = await LoadOrderNumberMapAsync(db, new[] { current.OrderId });
                    return Results.Ok(ToRefundDto(current, currentOrderMap));
                }

                return Results.BadRequest(new { message = "退款状态已变化，请刷新后重试" });
            }

            refund.Status = effectiveStatus;
            refund.RefundMethod = refundMethod;
            refund.RefundCny = refundCny;
            refund.AdminNote = adminNote;
            refund.UpdatedAt = now;
            refund.ProcessedAt = now;

            if (effectiveStatus == RefundStatus.Approved)
            {
                var approveResult = await ApplyApprovedRefundAsync(db, refund, growthService);
                if (!approveResult.Success)
                {
                    await transaction.RollbackAsync(context.RequestAborted);
                    return Results.BadRequest(new { message = approveResult.ErrorMessage });
                }

                db.WalletTransactions.Add(new WalletTransaction
                {
                    UserId = refund.UserId,
                    Amount = refund.Amount,
                    BalanceAfter = approveResult.BalanceAfter,
                    CheckInCoinAmount = approveResult.CheckInCoinAmount,
                    CheckInCoinBalanceAfter = approveResult.CheckInCoinBalanceAfter,
                    Type = WalletTransactionType.Refund,
                    ReferenceType = "Refund",
                    ReferenceId = refund.Id.ToString(),
                    ReferenceNo = approveResult.OrderNo,
                    IdempotencyKey = $"refund:{refund.Id}:approve",
                    Note = $"退款订单 {approveResult.OrderNo}"
                });

                await events.PublishAsync(
                    NotificationEventTypes.RefundApproved,
                    new RefundApprovedNotification(refund.UserId, approveResult.OrderNo, refund.Amount, refund.CheckInCoinAmount),
                    context.RequestAborted);

                await WriteAuditLogAsync(
                    db,
                    context,
                    "RefundApproved",
                    "RefundRequest",
                    refund.Id.ToString(),
                    $"通过退款：订单 {approveResult.OrderNo}，金额 {refund.Amount:F2}，备注：{adminNote}");
            }
            else if (effectiveStatus == RefundStatus.AwaitingExternalRefund)
            {
                if (refund.TicketId.HasValue)
                {
                    var ticket = await db.CustomerServiceTickets.FindAsync(refund.TicketId.Value);
                    if (ticket is not null)
                    {
                        ticket.Status = TicketStatus.Processing;
                        ticket.AdminReply = string.IsNullOrWhiteSpace(adminNote) ? "退款已批准，等待外部退款处理" : adminNote;
                        ticket.UpdatedAt = now;
                    }
                }

                var pendingOrderNo = await db.Orders.AsNoTracking()
                    .Where(x => x.Id == refund.OrderId)
                    .Select(x => x.OrderNo)
                    .FirstOrDefaultAsync() ?? refund.OrderId.ToString();

                db.Notices.Add(new Notice
                {
                    Kind = NoticeKind.System,
                    UserId = refund.UserId,
                    Title = "退款已批准",
                    Summary = "等待原支付渠道退款",
                    Content = $"订单 {pendingOrderNo} 的退款申请已批准，系统正在等待原支付渠道处理，到账时间以支付平台为准。",
                    Level = NoticeLevel.Info,
                    TargetScope = "User",
                    IsActive = true
                });

                await WriteAuditLogAsync(
                    db,
                    context,
                    "RefundApprovedExternalPending",
                    "RefundRequest",
                    refund.Id.ToString(),
                    $"批准外部退款，等待渠道退款；金额 {refund.RefundCny:F2} CNY，备注：{adminNote}");
            }
            else
            {
                if (refund.TicketId.HasValue)
                {
                    var ticket = await db.CustomerServiceTickets.FindAsync(refund.TicketId.Value);
                    if (ticket is not null)
                    {
                        ticket.Status = TicketStatus.Processing;
                        ticket.AdminReply = string.IsNullOrWhiteSpace(adminNote) ? ticket.AdminReply : adminNote;
                        ticket.UpdatedAt = now;
                    }
                }

                await WriteAuditLogAsync(
                    db,
                    context,
                    "RefundRejected",
                    "RefundRequest",
                    refund.Id.ToString(),
                    $"拒绝退款：{refund.Reason}，备注：{adminNote}");
            }

            var operatorName = await GetOperatorNameAsync(db, context);
            await MarkAdminTaskProcessedAsync(
                db,
                "RefundRequest",
                refund.Id,
                operatorName,
                effectiveStatus == RefundStatus.Approved
                    ? "已通过退款"
                    : effectiveStatus == RefundStatus.AwaitingExternalRefund
                        ? "已批准，等待外部退款"
                        : "已拒绝退款",
                now);

            try
            {
                await db.SaveChangesAsync(context.RequestAborted);
                await transaction.CommitAsync(context.RequestAborted);
            }
            catch (DbUpdateException)
            {
                await transaction.RollbackAsync(context.RequestAborted);
                db.ChangeTracker.Clear();
                var current = await db.RefundRequests.AsNoTracking().FirstAsync(x => x.Id == id, context.RequestAborted);
                if (current.Status == effectiveStatus)
                {
                    var currentOrderMap = await LoadOrderNumberMapAsync(db, new[] { current.OrderId });
                    return Results.Ok(ToRefundDto(current, currentOrderMap));
                }
                throw;
            }

            if (effectiveStatus == RefundStatus.AwaitingExternalRefund)
            {
                await transaction.DisposeAsync();
                await orderGuard.DisposeAsync();
                db.ChangeTracker.Clear();

                var orderNo = await db.Orders.AsNoTracking()
                    .Where(x => x.Id == refund.OrderId)
                    .Select(x => x.OrderNo)
                    .FirstOrDefaultAsync(CancellationToken.None);
                if (!string.IsNullOrWhiteSpace(orderNo))
                {
                    var execution = await TryExecuteYipayRefundAsync(
                        db, refund, orderNo, yipayRefund, CancellationToken.None);
                    if (execution.Attempted && execution.Success)
                    {
                        await MarkExternalRefundProviderSucceededAsync(
                            db, refund.Id, execution.ProviderRefundNo,
                            $"[渠道已退款] {execution.Message}", CancellationToken.None);
                        var completion = await CompleteExternalRefundAsync(
                            db,
                            context,
                            orderLock,
                            growthService,
                            refund.Id,
                            execution.ProviderRefundNo,
                            $"[自动退款] {execution.Message}",
                            CancellationToken.None);
                        if (completion.Success && completion.Refund is not null)
                        {
                            refund = completion.Refund;
                        }
                    }
                    else if (execution.Attempted)
                    {
                        var failedNote = execution.OutcomeUnknown
                            ? $"[自动退款结果未知] {execution.Message}；请先在渠道后台核实，避免重复退款"
                            : $"[自动退款失败] {execution.Message}";
                        var failed = await MarkExternalRefundFailedAsync(
                            db, context, orderLock, refund.Id, failedNote, CancellationToken.None);
                        if (failed is not null)
                        {
                            refund = failed;
                        }
                    }

                    // The provider call runs after the approval commit. Always
                    // return the latest persisted state to the admin console.
                    refund = await db.RefundRequests.AsNoTracking()
                        .FirstAsync(x => x.Id == id, CancellationToken.None);
                }
            }

            var orderMap = await LoadOrderNumberMapAsync(db, new[] { refund.OrderId });
            return Results.Ok(ToRefundDto(refund, orderMap));
        });

        admin.MapPost("/refunds/{id:int}/external-refund", async (
            int id,
            AdminCompleteExternalRefundRequest request,
            HttpContext context,
            AppDbContext db,
            IOrderLock orderLock,
            UserGrowthService growthService,
            CancellationToken cancellationToken) =>
        {
            var refund = await db.RefundRequests.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id, cancellationToken);
            if (refund is null) return Results.NotFound();
            if (refund.RefundMethod != RefundMethod.External)
                return Results.BadRequest(new { message = "该退款不是外部支付退款" });

            var providerRefundNo = request.ProviderRefundNo?.Trim() ?? string.Empty;
            if (string.IsNullOrWhiteSpace(providerRefundNo))
                return Results.BadRequest(new { message = "请填写渠道退款单号" });
            if (providerRefundNo.Length > 120)
                return Results.BadRequest(new { message = "渠道退款单号不能超过 120 个字符" });
            var adminNote = request.AdminNote?.Trim() ?? string.Empty;

            if (refund.Status == RefundStatus.ExternalRefunded)
            {
                if (string.Equals(refund.ProviderRefundNo, providerRefundNo, StringComparison.Ordinal))
                {
                    var existingOrderMap = await LoadOrderNumberMapAsync(db, new[] { refund.OrderId });
                    return Results.Ok(ToRefundDto(refund, existingOrderMap));
                }
                return Results.BadRequest(new { message = "该退款已登记其他渠道退款单号" });
            }
            if (refund.Status != RefundStatus.AwaitingExternalRefund && refund.Status != RefundStatus.ExternalRefundFailed)
                return Results.BadRequest(new { message = "该退款当前不可登记外部退款" });

            var balanceError = await ValidateRechargeRefundBalanceAsync(db, refund);
            if (balanceError is not null) return Results.BadRequest(new { message = balanceError });

            var completion = await CompleteExternalRefundAsync(
                db, context, orderLock, growthService, id, providerRefundNo, adminNote, cancellationToken);
            if (!completion.Success)
                return Results.BadRequest(new { message = completion.ErrorMessage });

            var orderMap = await LoadOrderNumberMapAsync(db, new[] { completion.Refund!.OrderId });
            return Results.Ok(ToRefundDto(completion.Refund!, orderMap));
        });

        admin.MapPost("/refunds/{id:int}/external-failed", async (
            int id,
            AdminFailExternalRefundRequest request,
            HttpContext context,
            AppDbContext db,
            IOrderLock orderLock,
            CancellationToken cancellationToken) =>
        {
            var refund = await db.RefundRequests.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id, cancellationToken);
            if (refund is null) return Results.NotFound();
            if (refund.RefundMethod != RefundMethod.External)
                return Results.BadRequest(new { message = "该退款不是外部支付退款" });
            if (refund.Status != RefundStatus.AwaitingExternalRefund && refund.Status != RefundStatus.ExternalRefundFailed)
                return Results.BadRequest(new { message = "该退款当前不可标记外部退款失败" });

            var adminNote = request.AdminNote?.Trim() ?? string.Empty;
            var current = await MarkExternalRefundFailedAsync(
                db, context, orderLock, id, adminNote, cancellationToken);
            if (current is null)
                return Results.BadRequest(new { message = "退款状态已变化，请刷新后重试" });

            var orderMap = await LoadOrderNumberMapAsync(db, new[] { current.OrderId });
            return Results.Ok(ToRefundDto(current, orderMap));
        });

        admin.MapPost("/refunds/{id:int}/external-refund/execute", async (
            int id,
            HttpContext context,
            AppDbContext db,
            IOrderLock orderLock,
            IYipayRefundService yipayRefund,
            UserGrowthService growthService,
            CancellationToken cancellationToken) =>
        {
            var refund = await db.RefundRequests.AsNoTracking()
                .FirstOrDefaultAsync(x => x.Id == id, cancellationToken);
            if (refund is null) return Results.NotFound();
            if (refund.RefundMethod != RefundMethod.External)
                return Results.BadRequest(new { message = "该退款不是外部支付退款" });
            if (refund.Status != RefundStatus.AwaitingExternalRefund && refund.Status != RefundStatus.ExternalRefundFailed)
                return Results.BadRequest(new { message = "该退款当前不可执行渠道退款" });

            var balanceError = await ValidateRechargeRefundBalanceAsync(db, refund);
            if (balanceError is not null) return Results.BadRequest(new { message = balanceError });

            var orderNo = await db.Orders.AsNoTracking()
                .Where(x => x.Id == refund.OrderId)
                .Select(x => x.OrderNo)
                .FirstOrDefaultAsync(cancellationToken);
            if (string.IsNullOrWhiteSpace(orderNo))
                return Results.BadRequest(new { message = "退款关联订单不存在" });

            string providerRefundNo;
            if (!string.IsNullOrWhiteSpace(refund.ProviderRefundNo))
            {
                // A previous provider call already succeeded but local
                // completion did not. Reuse the recorded reference and never
                // call the provider twice.
                providerRefundNo = refund.ProviderRefundNo;
            }
            else
            {
                var execution = await TryExecuteYipayRefundAsync(
                    db, refund, orderNo, yipayRefund, CancellationToken.None);
                if (!execution.Attempted)
                    return Results.BadRequest(new { message = execution.Message });

                if (!execution.Success)
                {
                    var failedNote = execution.OutcomeUnknown
                        ? $"[自动退款结果未知] {execution.Message}；请先在渠道后台核实，避免重复退款"
                        : $"[自动退款失败] {execution.Message}";
                    var failed = await MarkExternalRefundFailedAsync(
                        db, context, orderLock, id, failedNote, CancellationToken.None);
                    if (failed is null)
                        return Results.BadRequest(new { message = "退款状态已变化，请刷新后重试" });

                    var failedMap = await LoadOrderNumberMapAsync(db, new[] { failed.OrderId });
                    return Results.Ok(ToRefundDto(failed, failedMap));
                }

                providerRefundNo = execution.ProviderRefundNo;
                await MarkExternalRefundProviderSucceededAsync(
                    db, id, providerRefundNo, $"[渠道已退款] {execution.Message}", CancellationToken.None);
            }

            var completion = await CompleteExternalRefundAsync(
                db,
                context,
                orderLock,
                growthService,
                id,
                providerRefundNo,
                "[自动退款] 渠道退款成功",
                CancellationToken.None);
            if (!completion.Success)
                return Results.BadRequest(new { message = completion.ErrorMessage });

            var orderMap = await LoadOrderNumberMapAsync(db, new[] { completion.Refund!.OrderId });
            return Results.Ok(ToRefundDto(completion.Refund!, orderMap));
        });

        admin.MapGet("/coupons", async (string? search, bool? isActive, int? page, int? pageSize, AppDbContext db) =>
        {
            var safePageSize = Math.Clamp(pageSize ?? 20, 1, 100);
            var safePage = Math.Max(page ?? 1, 1);
            var query = db.Coupons.AsNoTracking().AsQueryable();
            if (!string.IsNullOrWhiteSpace(search))
            {
                var keyword = search.Trim();
                query = query.Where(x => x.Name.Contains(keyword) || x.Code.Contains(keyword));
            }
            if (isActive.HasValue) query = query.Where(x => x.IsActive == isActive.Value);

            var total = await query.CountAsync();
            var totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)safePageSize));
            safePage = Math.Min(safePage, totalPages);
            var coupons = await query.OrderByDescending(x => x.CreatedAt).ThenByDescending(x => x.Id)
                .Skip((safePage - 1) * safePageSize).Take(safePageSize).ToListAsync();
            var scopeNames = await LoadCouponScopeNamesAsync(db, coupons);
            var couponIds = coupons.Select(x => x.Id).ToList();
            var claimedCounts = await db.UserCoupons.Where(x => couponIds.Contains(x.CouponId))
                .GroupBy(x => x.CouponId)
                .Select(x => new { CouponId = x.Key, Count = x.Count() })
                .ToDictionaryAsync(x => x.CouponId, x => x.Count);
            var usedCounts = await db.UserCoupons.Where(x => couponIds.Contains(x.CouponId) && x.Status == UserCouponStatus.Used)
                .GroupBy(x => x.CouponId)
                .Select(x => new { CouponId = x.Key, Count = x.Count() })
                .ToDictionaryAsync(x => x.CouponId, x => x.Count);
            return Results.Ok(new
            {
                items = coupons.Select(coupon => ToCouponDto(
                    coupon,
                    scopeNames.Categories,
                    scopeNames.Resources,
                    claimedCounts.GetValueOrDefault(coupon.Id),
                    usedCounts.GetValueOrDefault(coupon.Id))),
                total,
                page = safePage,
                pageSize = safePageSize,
                totalPages
            });
        });

        admin.MapPost("/coupons", async (AdminUpsertCouponRequest request, HttpContext context, AppDbContext db) =>
        {
            var validation = ValidateCouponRequest(request);
            if (!validation.Success) return Results.BadRequest(new { message = validation.ErrorMessage });
            var scopeError = await ValidateCouponScopeAsync(db, request);
            if (scopeError is not null) return Results.BadRequest(new { message = scopeError });
            var code = NormalizeCouponCode(request.Code);
            if (string.IsNullOrWhiteSpace(code)) code = await GenerateCouponCodeAsync(db);
            if (await db.Coupons.AnyAsync(x => x.Code.ToLower() == code.ToLower()))
                return Results.BadRequest(new { message = "优惠券编码已存在" });

            var coupon = new Coupon();
            ApplyCoupon(coupon, request, validation.ApplicableOrderType, code);

            db.Coupons.Add(coupon);
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "CouponCreated", "Coupon", coupon.Id.ToString(), $"创建优惠券：{coupon.Name}，编码={coupon.Code}，优惠={coupon.DiscountValue}");
            var createdScopeNames = await LoadCouponScopeNamesAsync(db, new[] { coupon });
            return Results.Ok(ToCouponDto(coupon, createdScopeNames.Categories, createdScopeNames.Resources));
        });

        admin.MapPut("/coupons/{id:int}", async (int id, AdminUpsertCouponRequest request, HttpContext context, AppDbContext db) =>
        {
            var coupon = await db.Coupons.FindAsync(id);
            if (coupon is null) return Results.NotFound();
            var before = $"{coupon.Name}，编码={coupon.Code}，优惠={coupon.DiscountValue}，启用={coupon.IsActive}";

            var validation = ValidateCouponRequest(request);
            if (!validation.Success) return Results.BadRequest(new { message = validation.ErrorMessage });
            var scopeError = await ValidateCouponScopeAsync(db, request);
            if (scopeError is not null) return Results.BadRequest(new { message = scopeError });
            var code = NormalizeCouponCode(request.Code);
            if (string.IsNullOrWhiteSpace(code)) code = coupon.Code;
            if (await db.Coupons.AnyAsync(x => x.Code.ToLower() == code.ToLower() && x.Id != id))
                return Results.BadRequest(new { message = "优惠券编码已存在" });

            ApplyCoupon(coupon, request, validation.ApplicableOrderType, code);

            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "CouponUpdated", "Coupon", coupon.Id.ToString(), $"更新优惠券；之前：{before}；之后：{coupon.Name}，编码={coupon.Code}，优惠={coupon.DiscountValue}，启用={coupon.IsActive}");
            var updatedScopeNames = await LoadCouponScopeNamesAsync(db, new[] { coupon });
            return Results.Ok(ToCouponDto(coupon, updatedScopeNames.Categories, updatedScopeNames.Resources));
        });

        admin.MapDelete("/coupons/{id:int}", async (int id, HttpContext context, AppDbContext db) =>
        {
            var coupon = await db.Coupons.FindAsync(id);
            if (coupon is null) return Results.NotFound();
            if (await db.UserCoupons.AnyAsync(x => x.CouponId == id))
                return Results.BadRequest(new { message = "已有用户兑换该优惠券，无法删除；请改为停用" });
            var name = coupon.Name;
            db.Coupons.Remove(coupon);
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "CouponDeleted", "Coupon", id.ToString(), $"删除优惠券：{name}");
            return Results.Ok(new { success = true });
        });

        admin.MapGet("/questions", async (string? search, bool? isPublic, int? page, int? pageSize, AppDbContext db) =>
        {
            var query = db.Questions.AsNoTracking().AsQueryable();
            if (!string.IsNullOrWhiteSpace(search))
            {
                var keyword = search.Trim();
                query = query.Where(x => x.Content.Contains(keyword) || (x.Reply != null && x.Reply.Contains(keyword)));
            }
            if (isPublic.HasValue) query = query.Where(x => x.IsPublic == isPublic.Value);
            var ordered = query.OrderByDescending(x => x.CreatedAt);
            var paged = page.HasValue || pageSize.HasValue;
            var safePageSize = Math.Clamp(pageSize ?? 20, 1, 100);
            var safePage = Math.Max(page ?? 1, 1);
            var total = paged ? await query.CountAsync() : 0;
            var totalPages = paged ? Math.Max(1, (int)Math.Ceiling(total / (double)safePageSize)) : 1;
            if (paged) safePage = Math.Min(safePage, totalPages);
            var questions = paged
                ? await ordered.Skip((safePage - 1) * safePageSize).Take(safePageSize).ToListAsync()
                : await ordered.ToListAsync();
            var resourceIds = questions.Where(x => x.ResourceItemId.HasValue).Select(x => x.ResourceItemId!.Value).Distinct().ToList();
            var userIds = questions.Select(x => x.UserId).Distinct().ToList();
            var resources = await db.Resources.Where(x => resourceIds.Contains(x.Id)).ToDictionaryAsync(x => x.Id, x => x.Title);
            var users = await db.Users.Where(x => userIds.Contains(x.Id)).ToDictionaryAsync(x => x.Id, x => new { x.Id, x.Name, x.Email });

            var items = questions.Select(question => new
            {
                question.Id,
                question.ResourceItemId,
                resourceTitle = question.ResourceItemId.HasValue && resources.TryGetValue(question.ResourceItemId.Value, out var resourceTitle) ? resourceTitle : null,
                question.Content,
                question.Reply,
                question.IsPublic,
                question.CreatedAt,
                question.RepliedAt,
                user = users.TryGetValue(question.UserId, out var user)
                    ? new { user.Id, user.Name, user.Email }
                    : new { Id = question.UserId, Name = "未知用户", Email = string.Empty }
            });

            return paged
                ? Results.Ok(new { items, total, page = safePage, pageSize = safePageSize, totalPages })
                : Results.Ok(items);
        });

        admin.MapPut("/questions/{id:int}/reply", async (int id, AdminReplyQuestionRequest request, HttpContext context, AppDbContext db) =>
        {
            var reply = request.Reply?.Trim() ?? string.Empty;
            if (string.IsNullOrWhiteSpace(reply))
                return Results.BadRequest(new { message = "回复内容不能为空" });
            if (reply.Length > 1000)
                return Results.BadRequest(new { message = "回复内容不能超过 1000 字" });

            var question = await db.Questions.FindAsync(id);
            if (question is null) return Results.NotFound();
            var wasReplied = !string.IsNullOrWhiteSpace(question.Reply);
            question.Reply = reply;
            question.IsPublic = request.IsPublic;
            question.RepliedAt = DateTime.UtcNow;
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, wasReplied ? "QuestionReplyUpdated" : "QuestionReplied", "ResourceQuestion", question.Id.ToString(), $"{(wasReplied ? "更新" : "新增")}问答回复 #{question.Id}，公开={question.IsPublic}");
            return Results.Ok(new { question.Id, question.Reply, question.IsPublic, question.RepliedAt });
        });

        admin.MapPut("/questions/{id:int}/visibility", async (int id, AdminUpdateQuestionVisibilityRequest request, HttpContext context, AppDbContext db) =>
        {
            var question = await db.Questions.FindAsync(id);
            if (question is null) return Results.NotFound();
            if (question.IsPublic == request.IsPublic)
                return Results.Ok(new { question.Id, question.IsPublic, question.Reply, question.RepliedAt });

            question.IsPublic = request.IsPublic;
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "QuestionVisibilityUpdated", "ResourceQuestion", question.Id.ToString(), $"问答 #{question.Id} 展示状态改为 {(request.IsPublic ? "公开" : "私密")}");
            return Results.Ok(new { question.Id, question.IsPublic, question.Reply, question.RepliedAt });
        });

    }
}
