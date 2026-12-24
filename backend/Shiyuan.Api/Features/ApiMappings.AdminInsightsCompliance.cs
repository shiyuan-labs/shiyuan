using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using System.Text;
using Shiyuan.Api.Contracts;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Infrastructure;
using Shiyuan.Api.Platform.Reconciliation;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static void MapAdminInsightsComplianceApi(RouteGroupBuilder admin)
    {
        admin.MapGet("/dashboard", async (AppDbContext db) =>
        {
            var paidAmounts = await db.Orders.Where(x => x.Status == OrderStatus.Paid).Select(x => x.PayableAmount - x.CheckInCoinUsed).ToListAsync();
            return Results.Ok(new
            {
                users = await db.Users.CountAsync(),
                resources = await db.Resources.CountAsync(),
                categories = await db.Categories.CountAsync(),
                membershipPlans = await db.MembershipPlans.CountAsync(),
                banners = await db.Banners.CountAsync(),
                campaigns = await db.Campaigns.CountAsync(),
                bundles = await db.ResourceBundles.CountAsync(),
                articles = await db.Articles.CountAsync(),
                topics = await db.Topics.CountAsync(),
                paymentChannels = await db.PaymentChannels.CountAsync(),
                notices = await db.Notices.CountAsync(),
                adminRoles = await db.AdminRoles.CountAsync(),
                mediaAssets = await db.MediaAssets.CountAsync(),
                questions = await db.Questions.CountAsync(),
                tickets = await db.CustomerServiceTickets.CountAsync(),
                openTickets = await db.CustomerServiceTickets.CountAsync(x => x.Status == TicketStatus.Open || x.Status == TicketStatus.Processing),
                refunds = await db.RefundRequests.CountAsync(),
                pendingRefunds = await db.RefundRequests.CountAsync(x => x.Status == RefundStatus.Pending),
                paidOrders = paidAmounts.Count,
                revenue = paidAmounts.Sum(),
                modules = GetAdminModuleCatalog(),
                operationsSummary = await GetOperationsSummaryAsync(db)
            });
        });

        admin.MapGet("/operations-center", async (AppDbContext db) => Results.Ok(await BuildOperationsCenterPayloadAsync(db)));

        admin.MapGet("/finance-report", async (string? range, AppDbContext db) =>
            Results.Ok(await BuildFinanceReportAsync(db, range)));

        admin.MapGet("/reconciliation", async (ReconciliationService service, CancellationToken cancellationToken) =>
        {
            var issues = await service.CheckAsync(cancellationToken);
            return Results.Ok(new
            {
                checkedAt = DateTime.UtcNow,
                issueCount = issues.Count,
                issues
            });
        });

        admin.MapGet("/audit-logs", async (string? search, string? action, int? page, int? pageSize, AppDbContext db) =>
        {
            var query = db.AuditLogs.AsNoTracking().AsQueryable();
            if (!string.IsNullOrWhiteSpace(search))
            {
                var keyword = search.Trim();
                query = query.Where(x => x.Action.Contains(keyword) || x.OperatorName.Contains(keyword) || x.Detail.Contains(keyword) || x.TargetType.Contains(keyword) || x.TargetId.Contains(keyword));
            }
            if (!string.IsNullOrWhiteSpace(action)) query = query.Where(x => x.Action == action.Trim());
            var ordered = query.OrderByDescending(x => x.CreatedAt);
            if (!page.HasValue && !pageSize.HasValue)
            {
                var legacyItems = await ordered.Take(100).ToListAsync();
                return Results.Ok(legacyItems.Select(ToAuditLogDto));
            }

            var safePageSize = Math.Clamp(pageSize ?? 20, 1, 100);
            var safePage = Math.Max(page ?? 1, 1);
            var total = await query.CountAsync();
            var totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)safePageSize));
            safePage = Math.Min(safePage, totalPages);
            var items = await ordered.Skip((safePage - 1) * safePageSize).Take(safePageSize).ToListAsync();
            return Results.Ok(new { items = items.Select(ToAuditLogDto), total, page = safePage, pageSize = safePageSize, totalPages });
        });

        admin.MapGet("/risk-events", async (string? search, string? status, string? severity, int? page, int? pageSize, AppDbContext db) =>
        {
            var query = db.RiskEvents.AsNoTracking().AsQueryable();
            if (!string.IsNullOrWhiteSpace(search))
            {
                var keyword = search.Trim();
                query = query.Where(x => x.Summary.Contains(keyword) || x.Detail.Contains(keyword) || x.EventType.Contains(keyword) || x.SourceType.Contains(keyword) || x.SourceId.Contains(keyword));
            }
            if (!string.IsNullOrWhiteSpace(status) && Enum.TryParse<RiskEventStatus>(status, true, out var riskStatus))
                query = query.Where(x => x.Status == riskStatus);
            if (!string.IsNullOrWhiteSpace(severity)) query = query.Where(x => x.Severity == severity.Trim());
            var ordered = query.OrderByDescending(x => x.CreatedAt);
            if (!page.HasValue && !pageSize.HasValue)
            {
                var legacyItems = await ordered.Take(100).ToListAsync();
                return Results.Ok(legacyItems.Select(ToRiskEventDto));
            }

            var safePageSize = Math.Clamp(pageSize ?? 20, 1, 100);
            var safePage = Math.Max(page ?? 1, 1);
            var total = await query.CountAsync();
            var totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)safePageSize));
            safePage = Math.Min(safePage, totalPages);
            var items = await ordered.Skip((safePage - 1) * safePageSize).Take(safePageSize).ToListAsync();
            return Results.Ok(new { items = items.Select(ToRiskEventDto), total, page = safePage, pageSize = safePageSize, totalPages });
        });

        admin.MapPost("/risk-events/{id:int}/resolve", async (int id, AdminResolveRiskEventRequest request, HttpContext context, AppDbContext db) =>
        {
            var riskEvent = await db.RiskEvents.FirstOrDefaultAsync(x => x.Id == id);
            if (riskEvent is null) return Results.NotFound();
            if (riskEvent.Status == RiskEventStatus.Resolved)
                return Results.Ok(new { riskEvent.Id, status = riskEvent.Status.ToString(), riskEvent.ResolvedAt });

            riskEvent.Status = RiskEventStatus.Resolved;
            riskEvent.ResolvedAt = DateTime.UtcNow;
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "RiskEventResolved", "RiskEvent", riskEvent.Id.ToString(), $"关闭风险事件 #{riskEvent.Id}：{riskEvent.Summary}；说明：{(string.IsNullOrWhiteSpace(request.Note) ? "未填写" : request.Note.Trim())}");
            return Results.Ok(new { riskEvent.Id, status = riskEvent.Status.ToString(), riskEvent.ResolvedAt });
        });

    }
}
