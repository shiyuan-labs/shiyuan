using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Platform;

/// <summary>
/// Resolved tickets with no new reply for three hours are closed automatically.
/// Runs every five minutes; the status/history writes are idempotent.
/// </summary>
public sealed class ResolvedTicketAutoCloseService(
    IServiceScopeFactory scopeFactory,
    ILogger<ResolvedTicketAutoCloseService> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(5));
        do
        {
            try
            {
                using var scope = scopeFactory.CreateScope();
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                var closed = await ProcessAsync(db, DateTime.UtcNow, stoppingToken);
                if (closed > 0) logger.LogInformation("Auto-closed {Count} resolved tickets", closed);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception ex)
            {
                logger.LogWarning(ex, "Resolved ticket auto-close run failed");
            }
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    public static async Task<int> ProcessAsync(AppDbContext db, DateTime now, CancellationToken cancellationToken = default)
    {
        var cutoff = now.AddHours(-3);
        var tickets = await db.CustomerServiceTickets
            .Where(x => x.Status == TicketStatus.Resolved)
            .ToListAsync(cancellationToken);
        if (tickets.Count == 0) return 0;

        var ticketIds = tickets.Select(x => x.Id).ToList();
        var lastMessageTimes = await db.TicketMessages
            .Where(x => ticketIds.Contains(x.TicketId))
            .GroupBy(x => x.TicketId)
            .Select(x => new { TicketId = x.Key, LastAt = x.Max(message => message.CreatedAt) })
            .ToDictionaryAsync(x => x.TicketId, x => x.LastAt, cancellationToken);
        var lastHistoryTimes = await db.TicketStatusHistories
            .Where(x => ticketIds.Contains(x.TicketId))
            .GroupBy(x => x.TicketId)
            .Select(x => new { TicketId = x.Key, LastAt = x.Max(history => history.CreatedAt) })
            .ToDictionaryAsync(x => x.TicketId, x => x.LastAt, cancellationToken);

        var closed = 0;
        foreach (var ticket in tickets)
        {
            var lastActivity = ticket.ResolvedAt ?? ticket.UpdatedAt;
            if (lastMessageTimes.TryGetValue(ticket.Id, out var lastMessage) && lastMessage > lastActivity)
                lastActivity = lastMessage;
            if (lastHistoryTimes.TryGetValue(ticket.Id, out var lastHistory) && lastHistory > lastActivity)
                lastActivity = lastHistory;
            if (lastActivity > cutoff) continue;

            ticket.Status = TicketStatus.Closed;
            ticket.ResolvedAt = now;
            ticket.UpdatedAt = now;
            db.TicketStatusHistories.Add(new TicketStatusHistory
            {
                TicketId = ticket.Id,
                FromStatus = TicketStatus.Resolved,
                ToStatus = TicketStatus.Closed,
                ChangedByRole = "System",
                ChangedByName = "系统",
                Note = "已解决超过 3 小时无新回复，系统自动关闭",
                CreatedAt = now
            });
            closed += 1;
        }

        if (closed > 0)
        {
            await db.SaveChangesAsync(cancellationToken);
        }
        return closed;
    }
}
