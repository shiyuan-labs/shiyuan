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
    private static async Task<SiteSettings> GetSiteSettingsAsync(AppDbContext db)
    {
        var settings = await db.SiteSettings.OrderBy(x => x.Id).FirstOrDefaultAsync();
        if (settings is not null)
        {
            return settings;
        }

        settings = new SiteSettings();
        ApplySiteSettings(settings, new AdminUpdateSiteSettingsRequest(
            "拾源",
            "拾源 SRC.BEST｜源码、服务端、建站方案",
            "原创整理 · 网盘交付 · 可运营的资源站 MVP，支持资源交易、会员体系、内容展示与后台运营配置。",
            "拾源,SRC.BEST,源码,服务端,建站方案,资源交易,会员系统",
            "把资源交易站做成真正可成交的产品",
            "资源只通过网盘链接交付，不提供站内上传与下载；支持 VIP、订单、问答、博客与后台运营配置。",
            "拾源",
            "/covers/og-image.jpg",
            "https://shiyuan.local",
            "index,follow",
            "https://shiyuan.local/sitemap.xml",
            "tech-cool",
            "split-dashboard",
            "compact",
            "metric-focus",
            "glass",
            "solid-panel",
            "balanced",
            "medium",
            "search,categories,featuredResources,campaigns,feed",
            string.Empty,
            "support@src.best",
            "copyright@src.best"));
        db.SiteSettings.Add(settings);
        await db.SaveChangesAsync();
        return settings;
    }

    private static async Task<LoginSecuritySettings> GetLoginSecuritySettingsAsync(AppDbContext db)
    {
        var settings = await db.LoginSecuritySettings.OrderBy(x => x.Id).FirstOrDefaultAsync();
        if (settings is not null)
        {
            return settings;
        }

        settings = new LoginSecuritySettings
        {
            RequireAdminTwoFactor = true,
            MaxFailedAttempts = 3,
            LockoutMinutes = 15,
            UpdatedAt = DateTime.UtcNow
        };
        db.LoginSecuritySettings.Add(settings);
        await db.SaveChangesAsync();
        return settings;
    }

    private static async Task<object> BuildLoginSecurityPayloadAsync(AppDbContext db, HttpContext context)
    {
        var settings = await GetLoginSecuritySettingsAsync(db);
        var users = await db.Users
            .Where(x => x.Role == UserRole.Admin)
            .OrderBy(x => x.Name)
            .ThenBy(x => x.Email)
            .ToListAsync();

        return new
        {
            settings.RequireAdminTwoFactor,
            settings.MaxFailedAttempts,
            settings.LockoutMinutes,
            settings.AdminIpAllowlistEnabled,
            settings.AdminIpAllowlistCidrs,
            settings.AdminIpAllowlistUpdatedAt,
            settings.UpdatedAt,
            isSuperAdmin = await IsCurrentUserSuperAdminAsync(db, context),
            users = users.Select(ToLoginSecurityUserDto)
        };
    }

    private static async Task UpsertRiskEventAsync(AppDbContext db, string eventType, string severity, string summary, string detail, string sourceType, string sourceId)
    {
        var riskEvent = await db.RiskEvents.FirstOrDefaultAsync(x => x.SourceType == sourceType && x.SourceId == sourceId && x.EventType == eventType);
        if (riskEvent is null)
        {
            db.RiskEvents.Add(new RiskEvent
            {
                EventType = eventType,
                Severity = severity,
                Summary = summary,
                Detail = detail,
                SourceType = sourceType,
                SourceId = sourceId,
                Status = RiskEventStatus.Open,
                CreatedAt = DateTime.UtcNow
            });
            return;
        }

        riskEvent.Severity = severity;
        riskEvent.Summary = summary;
        riskEvent.Detail = detail;
        riskEvent.Status = RiskEventStatus.Open;
        riskEvent.ResolvedAt = null;
    }

    private static async Task WriteAuditLogAsync(AppDbContext db, HttpContext context, string action, string targetType, string targetId, string detail)
    {
        var operatorUserId = context.User.GetUserId();
        var operatorName = context.User.Identity?.Name;
        if (string.IsNullOrWhiteSpace(operatorName) && operatorUserId > 0)
        {
            operatorName = await db.Users.Where(x => x.Id == operatorUserId).Select(x => x.Name).FirstOrDefaultAsync();
        }

        db.AuditLogs.Add(new AuditLog
        {
            Action = action,
            OperatorUserId = operatorUserId > 0 ? operatorUserId : null,
            OperatorName = string.IsNullOrWhiteSpace(operatorName) ? "系统" : operatorName,
            TargetType = targetType,
            TargetId = targetId,
            Detail = detail,
            IpAddress = context.Connection.RemoteIpAddress?.ToString() ?? string.Empty,
            CreatedAt = DateTime.UtcNow
        });
        await db.SaveChangesAsync();
    }


    private static async Task<object> BuildFinanceReportAsync(AppDbContext db, string? range)
    {
        var totalDays = range?.Trim().ToLowerInvariant() switch
        {
            "7d" => 7,
            "90d" => 90,
            _ => 30
        };
        var endDate = DateTime.UtcNow.Date;
        var startDate = endDate.AddDays(-(totalDays - 1));

        var paidOrders = await db.Orders
            .Include(x => x.Items)
            .Where(x => x.Status == OrderStatus.Paid && x.PaidAt.HasValue && x.PaidAt.Value >= startDate)
            .ToListAsync();
        var approvedRefunds = await db.RefundRequests
            .Where(x => x.Status == RefundStatus.Approved && x.ProcessedAt.HasValue && x.ProcessedAt.Value >= startDate)
            .ToListAsync();

        var grossRevenueStars = paidOrders.Sum(x => x.PayableAmount - x.CheckInCoinUsed);
        var refundAmountStars = approvedRefunds.Sum(x => x.Amount);
        var netRevenue = StarCurrency.ToCny(grossRevenueStars - refundAmountStars);
        var grossRevenue = StarCurrency.ToCny(grossRevenueStars);
        var refundAmount = StarCurrency.ToCny(refundAmountStars);
        var resourceRevenue = StarCurrency.ToCny(paidOrders.Where(x => x.Type == OrderType.Resource).Sum(x => x.PayableAmount - x.CheckInCoinUsed));
        var membershipRevenue = StarCurrency.ToCny(paidOrders.Where(x => x.Type == OrderType.Membership).Sum(x => x.PayableAmount - x.CheckInCoinUsed));
        var rechargeRevenue = StarCurrency.ToCny(paidOrders.Where(x => x.Type == OrderType.Recharge).Sum(x => x.PayableAmount));
        var arpu = paidOrders.Count == 0 ? 0m : decimal.Round(netRevenue / paidOrders.Count, 2);

        var resourceTitles = await db.Resources.ToDictionaryAsync(x => x.Id, x => x.Title);
        var topResources = paidOrders
            .Where(x => x.Type == OrderType.Resource)
            .SelectMany(order => order.Items
                .Where(item => item.ResourceItemId.HasValue)
                .Select(item => new
                {
                    ResourceItemId = item.ResourceItemId!.Value,
                    Title = resourceTitles.GetValueOrDefault(item.ResourceItemId!.Value, item.SnapshotTitle),
                    Revenue = StarCurrency.ToCny(order.PayableAmount <= 0m
                        ? 0m
                        : item.Price * item.Quantity * (order.PayableAmount - order.CheckInCoinUsed) / order.PayableAmount),
                    order.OrderNo
                }))
            .GroupBy(x => new { x.ResourceItemId, x.Title })
            .Select(group => new
            {
                title = group.Key.Title,
                orderCount = group.Select(x => x.OrderNo).Distinct().Count(),
                revenue = group.Sum(x => x.Revenue)
            })
            .OrderByDescending(x => x.revenue)
            .ThenByDescending(x => x.orderCount)
            .Take(5)
            .ToArray();

        var trend = Enumerable.Range(0, totalDays)
            .Select(offset => startDate.AddDays(offset))
            .Select(day =>
            {
                var paidOnDay = paidOrders.Where(x => x.PaidAt!.Value.Date == day).ToList();
                var refundedOnDay = approvedRefunds.Where(x => x.ProcessedAt!.Value.Date == day).ToList();
                var dayGrossRevenue = paidOnDay.Sum(x => x.PayableAmount - x.CheckInCoinUsed);
                var dayRefundAmount = refundedOnDay.Sum(x => x.Amount);
                return new
                {
                    period = day.ToString("yyyy-MM-dd"),
                    paidOrders = paidOnDay.Count,
                    refundedOrders = refundedOnDay.Count,
                    grossRevenue = StarCurrency.ToCny(dayGrossRevenue),
                    refundAmount = StarCurrency.ToCny(dayRefundAmount),
                    netRevenue = StarCurrency.ToCny(dayGrossRevenue - dayRefundAmount)
                };
            })
            .ToArray();

        return new
        {
            range = $"{totalDays}d",
            starsPerCny = StarCurrency.StarsPerCny,
            summary = new
            {
                paidOrders = paidOrders.Count,
                refundedOrders = approvedRefunds.Count,
                grossRevenue,
                refundAmount,
                netRevenue,
                resourceRevenue,
                membershipRevenue,
                rechargeRevenue,
                arpu
            },
            trend,
            topResources
        };
    }

}
