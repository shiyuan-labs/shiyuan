using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Infrastructure;
using Shiyuan.Api.Platform.Moderation;
using Shiyuan.Api.Platform.Orders;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static void MapPublicGroupBuyApi(RouteGroupBuilder api)
    {
        api.MapGet("/campaigns/{slug}/group-buy", async (string slug, int? resourceId, HttpContext context, AppDbContext db, IOrderLock orderLock) =>
        {
            var now = DateTime.UtcNow;
            await ExpireGroupBuyTeamsAsync(db, orderLock, null, context.RequestAborted);
            var campaign = await GetActiveGroupBuyCampaignAsync(db, slug);
            if (campaign is null) return Results.NotFound(new { message = "拼团活动不存在或已结束" });
            var campaignResourceIds = ParseCampaignResourceIds(campaign);
            var campaignResources = await db.Resources.Include(x => x.Category)
                .Where(x => campaignResourceIds.Contains(x.Id) && x.IsActive && x.PublishedAt <= now)
                .ToListAsync(context.RequestAborted);
            if (campaignResources.Count == 0) return Results.NotFound(new { message = "拼团资源不存在或已下架" });
            var resource = resourceId.HasValue
                ? campaignResources.FirstOrDefault(x => x.Id == resourceId.Value)
                : campaignResources.First();
            if (resource is null) return Results.NotFound(new { message = "所选拼团资源不在该活动范围内" });

            var teams = await db.GroupBuyTeams.AsNoTracking()
                .Where(x => x.CampaignId == campaign.Id && x.ResourceItemId == resource.Id && x.Status == GroupBuyTeamStatus.Open && x.ExpiresAt >= now)
                .OrderBy(x => x.ExpiresAt)
                .Take(20)
                .ToListAsync();
            var teamIds = teams.Select(x => x.Id).ToList();
            var members = teamIds.Count == 0
                ? new List<GroupBuyMember>()
                : await db.GroupBuyMembers.AsNoTracking().Where(x => teamIds.Contains(x.TeamId) && x.Status == GroupBuyMemberStatus.Paid).ToListAsync();
            var leaderIds = teams.Select(x => x.LeaderUserId).Distinct().ToList();
            var leaders = await db.Users.AsNoTracking().Where(x => leaderIds.Contains(x.Id)).ToDictionaryAsync(x => x.Id, x => x.Name);
            var userId = context.User.Identity?.IsAuthenticated == true ? context.User.GetUserId() : 0;
            var ownedResource = userId > 0 && await HasPurchasedResourceAsync(db, userId, resource.Id);
            var joinedMember = userId > 0
                ? await db.GroupBuyMembers.AsNoTracking()
                    .Where(x => x.CampaignId == campaign.Id && x.UserId == userId && x.Status == GroupBuyMemberStatus.Paid)
                    .Join(db.GroupBuyTeams.AsNoTracking().Where(team => team.ResourceItemId == resource.Id),
                        member => member.TeamId,
                        team => team.Id,
                        (member, team) => new { member.TeamId, Status = team.Status })
                    .FirstOrDefaultAsync()
                : null;

            return Results.Ok(new
            {
                campaign = ToCampaignDto(campaign),
                targetResourceIds = campaignResourceIds,
                resource = ToResourceCardDto(
                    resource,
                    false,
                    false,
                    GetInventoryAvailable(resource),
                    resource.Price,
                    false,
                    IsConsignment(resource)),
                resources = campaignResources.OrderBy(x => x.Id).Select(x => ToResourceCardDto(
                    x,
                    false,
                    false,
                    GetInventoryAvailable(x),
                    x.Price,
                    false,
                    IsConsignment(x))),
                teams = teams.Select(team =>
                {
                    var joinedCount = members.Count(x => x.TeamId == team.Id);
                    return new
                    {
                        team.Id,
                        leaderName = leaders.GetValueOrDefault(team.LeaderUserId, "拾源用户"),
                        joinedCount,
                        requiredSize = team.RequiredSize,
                        remaining = Math.Max(0, team.RequiredSize - joinedCount),
                        team.ExpiresAt,
                        team.CreatedAt
                    };
                }),
                joinedTeamId = joinedMember?.TeamId,
                joinedTeamStatus = joinedMember?.Status.ToString(),
                ownedResource,
                serverTime = now
            });
        });

        api.MapPost("/campaigns/{slug}/group-buy/teams", [Authorize] async (string slug, int? resourceId, HttpContext context, AppDbContext db, IOrderLock orderLock) =>
        {
            var now = DateTime.UtcNow;
            await ExpireGroupBuyTeamsAsync(db, orderLock, null, context.RequestAborted);
            var campaign = await GetActiveGroupBuyCampaignAsync(db, slug);
            if (campaign is null) return Results.BadRequest(new { message = "拼团活动不存在或已结束" });
            var campaignResourceIds = ParseCampaignResourceIds(campaign);
            var resource = await db.Resources.FirstOrDefaultAsync(x => campaignResourceIds.Contains(x.Id) && x.IsActive
                && x.PublishedAt <= now
                && (!resourceId.HasValue || x.Id == resourceId.Value));
            if (resource is null) return Results.BadRequest(new { message = "拼团资源不存在、已下架或不在活动范围内" });
            if (GetInventoryAvailable(resource) < campaign.GroupSize)
                return Results.BadRequest(new { message = "当前库存不足以支持成团" });
            var userId = context.User.GetUserId();
            if (await AccountStatusService.IsBannedAsync(db, userId, context.RequestAborted))
                return Results.BadRequest(new { message = "账号封禁期间不能参与拼团" });

            await using var userGuard = await orderLock.AcquireAsync($"user:{userId}:payment", context.RequestAborted);
            await using var transaction = await db.Database.BeginTransactionAsync(context.RequestAborted);
            await AcquireGroupBuyLocksAsync(db, $"payment:user:{userId}", context.RequestAborted);

            if (await HasJoinedGroupBuyResourceAsync(db, userId, campaign.Id, resource.Id, context.RequestAborted))
                return Results.BadRequest(new { message = "你已经参与过该资源的拼团" });
            if (await HasPurchasedResourceAsync(db, userId, resource.Id))
                return Results.BadRequest(new { message = "你已经拥有该资源，无需拼团" });
            if (!await IsWalletChannelEnabledAsync(db, OrderType.Resource))
                return Results.BadRequest(new { message = "余额支付通道未启用，请联系管理员" });

            var groupPrice = campaign.GroupPrice ?? 0m;
            var user = await db.Users.FirstOrDefaultAsync(x => x.Id == userId, context.RequestAborted);
            if (user is null) return Results.NotFound();
            if (user.WalletBalance < groupPrice)
                return Results.BadRequest(new { message = "余额不足，请先充值或使用演示账号" });

            var team = new GroupBuyTeam
            {
                CampaignId = campaign.Id,
                ResourceItemId = resource.Id,
                LeaderUserId = userId,
                RequiredSize = campaign.GroupSize ?? 3,
                GroupPrice = groupPrice,
                Status = GroupBuyTeamStatus.Open,
                ExpiresAt = now.AddHours(campaign.GroupExpireHours ?? 24),
                CreatedAt = now
            };
            db.GroupBuyTeams.Add(team);
            await db.SaveChangesAsync(context.RequestAborted);

            var debited = await db.Users
                .Where(x => x.Id == userId && x.WalletBalance >= groupPrice)
                .ExecuteUpdateAsync(setters => setters
                    .SetProperty(x => x.WalletBalance, x => x.WalletBalance - groupPrice), context.RequestAborted);
            if (debited == 0)
            {
                await transaction.RollbackAsync(context.RequestAborted);
                return Results.BadRequest(new { message = "余额不足，请先充值或使用演示账号" });
            }

            var walletAfter = await db.Users.AsNoTracking().Where(x => x.Id == userId)
                .Select(x => new { x.WalletBalance, x.CheckInCoinBalance })
                .SingleAsync(context.RequestAborted);
            var balanceAfter = walletAfter.WalletBalance;
            var walletTransaction = new WalletTransaction
            {
                UserId = userId,
                Amount = -groupPrice,
                BalanceAfter = balanceAfter,
                CheckInCoinAmount = 0m,
                CheckInCoinBalanceAfter = walletAfter.CheckInCoinBalance,
                Type = WalletTransactionType.Payment,
                ReferenceType = "GroupBuyTeam",
                ReferenceId = team.Id.ToString(),
                ReferenceNo = string.Empty,
                IdempotencyKey = $"groupbuy-pay:{team.Id}:{userId}",
                Note = $"拼团支付：{campaign.Title}"
            };
            db.WalletTransactions.Add(walletTransaction);
            await db.SaveChangesAsync(context.RequestAborted);

            db.GroupBuyMembers.Add(new GroupBuyMember
            {
                CampaignId = campaign.Id,
                TeamId = team.Id,
                UserId = userId,
                Status = GroupBuyMemberStatus.Paid,
                PaidAmount = groupPrice,
                WalletTransactionId = walletTransaction.Id,
                JoinedAt = now
            });
            await db.SaveChangesAsync(context.RequestAborted);
            await transaction.CommitAsync(context.RequestAborted);

            return Results.Ok(new
            {
                teamId = team.Id,
                paid = true,
                completed = false,
                remaining = Math.Max(0, team.RequiredSize - 1),
                expiresAt = team.ExpiresAt,
                walletBalance = balanceAfter
            });
        });

        api.MapPost("/campaigns/{slug}/group-buy/teams/{teamId:int}/join", [Authorize] async (string slug, int teamId, HttpContext context, AppDbContext db, IOrderLock orderLock) =>
        {
            var now = DateTime.UtcNow;
            await ExpireGroupBuyTeamsAsync(db, orderLock, null, context.RequestAborted);
            var campaign = await GetActiveGroupBuyCampaignAsync(db, slug);
            if (campaign is null) return Results.BadRequest(new { message = "拼团活动不存在或已结束" });
            var userId = context.User.GetUserId();
            if (await AccountStatusService.IsBannedAsync(db, userId, context.RequestAborted))
                return Results.BadRequest(new { message = "账号封禁期间不能参与拼团" });

            await using var teamGuard = await orderLock.AcquireAsync($"groupbuy:team:{teamId}", context.RequestAborted);
            await using var userGuard = await orderLock.AcquireAsync($"user:{userId}:payment", context.RequestAborted);
            await using var transaction = await db.Database.BeginTransactionAsync(context.RequestAborted);
            await AcquireGroupBuyLocksAsync(db, $"groupbuy:team:{teamId}", context.RequestAborted);
            await AcquireGroupBuyLocksAsync(db, $"payment:user:{userId}", context.RequestAborted);

            var team = await db.GroupBuyTeams.FirstOrDefaultAsync(x => x.Id == teamId && x.CampaignId == campaign.Id, context.RequestAborted);
            if (team is null) return Results.NotFound();
            var resource = await db.Resources.FirstOrDefaultAsync(x => x.Id == team.ResourceItemId && x.IsActive && x.PublishedAt <= now, context.RequestAborted);
            if (resource is null) return Results.BadRequest(new { message = "拼团资源不存在或已下架" });
            if (team.Status != GroupBuyTeamStatus.Open) return Results.BadRequest(new { message = "该团已结束，请发起新团" });
            if (team.ExpiresAt < now) return Results.BadRequest(new { message = "该团已过期，请发起新团" });
            if (await HasJoinedGroupBuyResourceAsync(db, userId, campaign.Id, resource.Id, context.RequestAborted))
                return Results.BadRequest(new { message = "你已经参与过该资源的拼团" });
            if (await HasPurchasedResourceAsync(db, userId, resource.Id))
                return Results.BadRequest(new { message = "你已经拥有该资源，无需拼团" });
            if (!await IsWalletChannelEnabledAsync(db, OrderType.Resource))
                return Results.BadRequest(new { message = "余额支付通道未启用，请联系管理员" });

            var paidMembers = await db.GroupBuyMembers.Where(x => x.TeamId == team.Id && x.Status == GroupBuyMemberStatus.Paid).ToListAsync(context.RequestAborted);
            if (paidMembers.Count >= team.RequiredSize)
                return Results.BadRequest(new { message = "该团已满员" });
            if (GetInventoryAvailable(resource) < 1)
                return Results.BadRequest(new { message = "当前资源库存不足，无法参团" });

            var groupPrice = team.GroupPrice;
            var user = await db.Users.FirstOrDefaultAsync(x => x.Id == userId, context.RequestAborted);
            if (user is null) return Results.NotFound();
            if (user.WalletBalance < groupPrice)
                return Results.BadRequest(new { message = "余额不足，请先充值或使用演示账号" });

            var debited = await db.Users
                .Where(x => x.Id == userId && x.WalletBalance >= groupPrice)
                .ExecuteUpdateAsync(setters => setters
                    .SetProperty(x => x.WalletBalance, x => x.WalletBalance - groupPrice), context.RequestAborted);
            if (debited == 0)
            {
                await transaction.RollbackAsync(context.RequestAborted);
                return Results.BadRequest(new { message = "余额不足，请先充值或使用演示账号" });
            }

            var walletAfter = await db.Users.AsNoTracking().Where(x => x.Id == userId)
                .Select(x => new { x.WalletBalance, x.CheckInCoinBalance })
                .SingleAsync(context.RequestAborted);
            var balanceAfter = walletAfter.WalletBalance;
            var walletTransaction = new WalletTransaction
            {
                UserId = userId,
                Amount = -groupPrice,
                BalanceAfter = balanceAfter,
                CheckInCoinAmount = 0m,
                CheckInCoinBalanceAfter = walletAfter.CheckInCoinBalance,
                Type = WalletTransactionType.Payment,
                ReferenceType = "GroupBuyTeam",
                ReferenceId = team.Id.ToString(),
                ReferenceNo = string.Empty,
                IdempotencyKey = $"groupbuy-pay:{team.Id}:{userId}",
                Note = $"拼团支付：{campaign.Title}"
            };
            db.WalletTransactions.Add(walletTransaction);
            await db.SaveChangesAsync(context.RequestAborted);
            var member = new GroupBuyMember
            {
                CampaignId = campaign.Id,
                TeamId = team.Id,
                UserId = userId,
                Status = GroupBuyMemberStatus.Paid,
                PaidAmount = groupPrice,
                WalletTransactionId = walletTransaction.Id,
                JoinedAt = now
            };
            db.GroupBuyMembers.Add(member);
            await db.SaveChangesAsync(context.RequestAborted);

            paidMembers = await db.GroupBuyMembers.Where(x => x.TeamId == team.Id && x.Status == GroupBuyMemberStatus.Paid).ToListAsync(context.RequestAborted);
            if (paidMembers.Count < team.RequiredSize)
            {
                await transaction.CommitAsync(context.RequestAborted);
                return Results.Ok(new
                {
                    teamId = team.Id,
                    paid = true,
                    completed = false,
                    remaining = team.RequiredSize - paidMembers.Count,
                    expiresAt = team.ExpiresAt,
                    walletBalance = balanceAfter
                });
            }

            // 满员：条件扣减库存，失败则整团退款。
            var stockClaimed = await db.Resources
                .Where(x => x.Id == resource.Id && x.InventoryCapacity - x.Sales >= paidMembers.Count)
                .ExecuteUpdateAsync(setters => setters.SetProperty(x => x.Sales, x => x.Sales + paidMembers.Count), context.RequestAborted);
            if (stockClaimed == 0)
            {
                team.Status = GroupBuyTeamStatus.Expired;
                team.CompletedAt = now;
                await RefundGroupBuyMembersAsync(db, team, paidMembers, now, context.RequestAborted);
                await db.SaveChangesAsync(context.RequestAborted);
                await transaction.CommitAsync(context.RequestAborted);
                return Results.BadRequest(new { message = "资源库存不足，拼团已取消并退款" });
            }

            var orderByUser = new Dictionary<int, Order>();
            foreach (var paidMember in paidMembers)
            {
                var order = new Order
                {
                    OrderNo = NewGroupBuyOrderNo(now),
                    UserId = paidMember.UserId,
                    Type = OrderType.Resource,
                    Status = OrderStatus.Paid,
                    OriginalAmount = resource.Price,
                    DiscountAmount = Math.Max(0, resource.Price - groupPrice),
                    PayableAmount = groupPrice,
                    Title = $"拼团：{resource.Title}",
                    CreatedAt = now,
                    PaidAt = now,
                    Items = new List<OrderItem>
                    {
                        new()
                        {
                            ResourceItemId = resource.Id,
                            SnapshotTitle = resource.Title,
                            Price = groupPrice,
                            Quantity = 1
                        }
                    }
                };
                db.Orders.Add(order);
                orderByUser[paidMember.UserId] = order;
            }
            await db.SaveChangesAsync(context.RequestAborted);

            foreach (var paidMember in paidMembers)
            {
                if (!orderByUser.TryGetValue(paidMember.UserId, out var order)) continue;
                paidMember.OrderId = order.Id;
                var payment = paidMember.WalletTransactionId.HasValue
                    ? await db.WalletTransactions.FirstOrDefaultAsync(x => x.Id == paidMember.WalletTransactionId.Value, context.RequestAborted)
                    : null;
                if (payment is not null)
                {
                    payment.ReferenceType = "Order";
                    payment.ReferenceId = order.Id.ToString();
                    payment.ReferenceNo = order.OrderNo;
                    payment.Note = $"拼团支付 {order.OrderNo}";
                }
                await EnsureDeliveryGrantAsync(db, paidMember.UserId, resource, order.Id);
            }

            team.Status = GroupBuyTeamStatus.Success;
            team.CompletedAt = now;
            await db.SaveChangesAsync(context.RequestAborted);
            await transaction.CommitAsync(context.RequestAborted);

            var myOrder = orderByUser.GetValueOrDefault(userId);
            return Results.Ok(new
            {
                teamId = team.Id,
                paid = true,
                completed = true,
                remaining = 0,
                orderNo = myOrder?.OrderNo,
                walletBalance = balanceAfter
            });
        });
    }

    private static async Task<bool> HasJoinedGroupBuyResourceAsync(
        AppDbContext db,
        int userId,
        int campaignId,
        int resourceId,
        CancellationToken cancellationToken)
    {
        var teamIds = db.GroupBuyTeams
            .Where(team => team.CampaignId == campaignId && team.ResourceItemId == resourceId)
            .Select(team => team.Id);
        return await db.GroupBuyMembers.AnyAsync(
            member => member.UserId == userId
                && member.Status == GroupBuyMemberStatus.Paid
                && teamIds.Contains(member.TeamId),
            cancellationToken);
    }

    private static async Task<Campaign?> GetActiveGroupBuyCampaignAsync(AppDbContext db, string slug)
    {
        var now = DateTime.UtcNow;
        return await db.Campaigns.FirstOrDefaultAsync(x => x.Slug == slug
            && x.IsActive
            && x.ActivityType == CampaignActivityType.GroupBuy
            && x.TargetResourceId != null
            && x.StartsAt <= now
            && (x.EndsAt == null || x.EndsAt >= now));
    }

    private static async Task AcquireGroupBuyLocksAsync(AppDbContext db, string key, CancellationToken cancellationToken)
    {
        if (!db.Database.IsNpgsql()) return;
        await db.Database.ExecuteSqlInterpolatedAsync(
            $"SELECT pg_advisory_xact_lock(hashtextextended({key}, 0))",
            cancellationToken);
    }

    private static async Task ExpireGroupBuyTeamsAsync(AppDbContext db, IOrderLock orderLock, int? campaignId, CancellationToken cancellationToken)
    {
        var now = DateTime.UtcNow;
        var query = db.GroupBuyTeams.AsNoTracking()
            .Where(x => x.Status == GroupBuyTeamStatus.Open && x.ExpiresAt < now);
        if (campaignId.HasValue) query = query.Where(x => x.CampaignId == campaignId.Value);
        var teamIds = await query.OrderBy(x => x.ExpiresAt).Select(x => x.Id).Take(20).ToListAsync(cancellationToken);

        foreach (var teamId in teamIds)
        {
            await using var teamGuard = await orderLock.AcquireAsync($"groupbuy:team:{teamId}", cancellationToken);
            await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
            await AcquireGroupBuyLocksAsync(db, $"groupbuy:team:{teamId}", cancellationToken);
            var team = await db.GroupBuyTeams.FirstOrDefaultAsync(x => x.Id == teamId, cancellationToken);
            if (team is null || team.Status != GroupBuyTeamStatus.Open || team.ExpiresAt >= DateTime.UtcNow)
            {
                await transaction.RollbackAsync(cancellationToken);
                continue;
            }

            var members = await db.GroupBuyMembers.Where(x => x.TeamId == team.Id && x.Status == GroupBuyMemberStatus.Paid).ToListAsync(cancellationToken);
            team.Status = GroupBuyTeamStatus.Expired;
            team.CompletedAt = DateTime.UtcNow;
            await RefundGroupBuyMembersAsync(db, team, members, DateTime.UtcNow, cancellationToken);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
    }

    private static async Task RefundGroupBuyMembersAsync(AppDbContext db, GroupBuyTeam team, List<GroupBuyMember> members, DateTime now, CancellationToken cancellationToken)
    {
        foreach (var member in members)
        {
            await db.Users
                .Where(x => x.Id == member.UserId)
                .ExecuteUpdateAsync(setters => setters
                    .SetProperty(x => x.WalletBalance, x => x.WalletBalance + member.PaidAmount), cancellationToken);
            var walletAfter = await db.Users.AsNoTracking().Where(x => x.Id == member.UserId)
                .Select(x => new { x.WalletBalance, x.CheckInCoinBalance })
                .SingleAsync(cancellationToken);
            db.WalletTransactions.Add(new WalletTransaction
            {
                UserId = member.UserId,
                Amount = member.PaidAmount,
                BalanceAfter = walletAfter.WalletBalance,
                CheckInCoinAmount = 0m,
                CheckInCoinBalanceAfter = walletAfter.CheckInCoinBalance,
                Type = WalletTransactionType.Refund,
                ReferenceType = "GroupBuyTeam",
                ReferenceId = team.Id.ToString(),
                ReferenceNo = string.Empty,
                IdempotencyKey = $"groupbuy-refund:{team.Id}:{member.UserId}",
                Note = "拼团失败退款"
            });
            member.Status = GroupBuyMemberStatus.Refunded;
            member.RefundedAt = now;
        }
    }

    private static string NewGroupBuyOrderNo(DateTime now)
        => $"G{now:yyyyMMddHHmmssfff}{Guid.NewGuid().ToString("N")[..4].ToUpperInvariant()}";
}
