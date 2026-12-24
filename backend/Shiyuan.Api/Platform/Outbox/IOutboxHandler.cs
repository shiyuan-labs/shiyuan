namespace Shiyuan.Api.Platform.Outbox;

public interface IOutboxHandler
{
    string EventType { get; }

    /// <summary>
    /// Handles an outbox event. Delivery is at-least-once, so handlers must be idempotent.
    /// </summary>
    Task HandleAsync(Guid eventId, string payload, CancellationToken cancellationToken);
}
