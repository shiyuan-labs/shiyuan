using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Data;

namespace Shiyuan.Api.Platform.Outbox;

/// <summary>
/// Single-instance outbox poller. When the API scales to multiple replicas,
/// claim rows with PostgreSQL FOR UPDATE SKIP LOCKED (or an equivalent lease).
/// </summary>
public sealed class OutboxWorker(IServiceScopeFactory scopeFactory, ILogger<OutboxWorker> logger) : BackgroundService
{
    private const int BatchSize = 20;
    private const int MaxRetries = 5;
    private static readonly TimeSpan PollInterval = TimeSpan.FromSeconds(5);
    private static readonly TimeSpan LockDuration = TimeSpan.FromMinutes(2);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        // Let the API finish startup and migrations before the first poll.
        await Task.Delay(TimeSpan.FromSeconds(5), stoppingToken);

        using var timer = new PeriodicTimer(PollInterval);
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                await ProcessBatchAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception exception)
            {
                logger.LogError(exception, "Outbox batch failed");
            }
        }
    }

    private async Task ProcessBatchAsync(CancellationToken cancellationToken)
    {
        using var scope = scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var now = DateTime.UtcNow;

        var messages = await db.OutboxMessages
            .Where(message =>
                (message.Status == OutboxStatuses.Pending && message.NextRetryAt <= now) ||
                (message.Status == OutboxStatuses.Processing && message.LockedUntil != null && message.LockedUntil < now))
            .OrderBy(message => message.Id)
            .Take(BatchSize)
            .ToListAsync(cancellationToken);

        if (messages.Count == 0)
        {
            return;
        }

        foreach (var message in messages)
        {
            message.Status = OutboxStatuses.Processing;
            message.LockedUntil = now.Add(LockDuration);
            message.LastError = string.Empty;
        }

        await db.SaveChangesAsync(cancellationToken);

        var handlers = scope.ServiceProvider.GetServices<IOutboxHandler>()
            .ToDictionary(handler => handler.EventType, StringComparer.OrdinalIgnoreCase);

        foreach (var message in messages)
        {
            try
            {
                if (!handlers.TryGetValue(message.EventType, out var handler))
                {
                    throw new InvalidOperationException($"No outbox handler registered for '{message.EventType}'.");
                }

                await handler.HandleAsync(message.EventId, message.Payload, cancellationToken);
                message.Status = OutboxStatuses.Processed;
                message.ProcessedAt = DateTime.UtcNow;
                message.LockedUntil = null;
                message.LastError = string.Empty;
            }
            catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
            {
                throw;
            }
            catch (Exception exception)
            {
                message.RetryCount++;
                message.LastError = exception.Message.Length > 2000 ? exception.Message[..2000] : exception.Message;
                message.LockedUntil = null;

                if (message.RetryCount >= MaxRetries)
                {
                    message.Status = OutboxStatuses.Dead;
                    message.NextRetryAt = DateTime.UtcNow.AddYears(100);
                }
                else
                {
                    message.Status = OutboxStatuses.Pending;
                    message.NextRetryAt = DateTime.UtcNow.Add(GetBackoff(message.RetryCount));
                }

                logger.LogWarning(
                    exception,
                    "Outbox message {MessageId} ({EventType}) failed, retry {RetryCount}/{MaxRetries}",
                    message.Id,
                    message.EventType,
                    message.RetryCount,
                    MaxRetries);
            }

            await db.SaveChangesAsync(cancellationToken);
        }
    }

    private static TimeSpan GetBackoff(int retryCount) => retryCount switch
    {
        1 => TimeSpan.FromMinutes(1),
        2 => TimeSpan.FromMinutes(5),
        3 => TimeSpan.FromMinutes(15),
        4 => TimeSpan.FromHours(1),
        _ => TimeSpan.FromHours(6)
    };
}
