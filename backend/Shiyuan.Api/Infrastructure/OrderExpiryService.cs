using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Data;

namespace Shiyuan.Api.Infrastructure;

public sealed class OrderExpiryService(IServiceScopeFactory scopeFactory, ILogger<OrderExpiryService> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        await CleanupAsync(stoppingToken);

        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(1));
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            await CleanupAsync(stoppingToken);
        }
    }

    private async Task CleanupAsync(CancellationToken cancellationToken)
    {
        try
        {
            using var scope = scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var expired = await OrderLifecycle.CancelExpiredAsync(db, cancellationToken: cancellationToken);
            var redundant = await OrderLifecycle.CancelRedundantAsync(db, cancellationToken: cancellationToken);
            if (expired + redundant > 0)
            {
                logger.LogInformation("Cancelled {Expired} expired and {Redundant} redundant pending orders", expired, redundant);
            }
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
        }
        catch (Exception error)
        {
            logger.LogWarning(error, "Pending order cleanup failed");
        }
    }
}
