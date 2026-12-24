namespace Shiyuan.Api.Platform.Outbox;

public interface IEventBus
{
    /// <summary>
    /// Adds an outbox message to the current DbContext. Does not call SaveChanges;
    /// the caller must commit it in the same transaction as the business change.
    /// </summary>
    Task PublishAsync(string eventType, object payload, CancellationToken cancellationToken = default);

    Task PublishAsync(Guid eventId, string eventType, object payload, CancellationToken cancellationToken = default);
}
