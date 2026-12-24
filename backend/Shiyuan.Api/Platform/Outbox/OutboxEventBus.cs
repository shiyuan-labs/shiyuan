using System.Text.Json;
using Shiyuan.Api.Data;

namespace Shiyuan.Api.Platform.Outbox;

public sealed class OutboxEventBus(AppDbContext db) : IEventBus
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public Task PublishAsync(string eventType, object payload, CancellationToken cancellationToken = default)
        => PublishAsync(Guid.NewGuid(), eventType, payload, cancellationToken);

    public Task PublishAsync(Guid eventId, string eventType, object payload, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(eventType))
        {
            throw new ArgumentException("Event type is required.", nameof(eventType));
        }

        db.OutboxMessages.Add(new OutboxMessage
        {
            EventId = eventId == Guid.Empty ? Guid.NewGuid() : eventId,
            EventType = eventType.Trim(),
            Payload = JsonSerializer.Serialize(payload, JsonOptions),
            Status = OutboxStatuses.Pending,
            RetryCount = 0,
            NextRetryAt = DateTime.UtcNow,
            CreatedAt = DateTime.UtcNow
        });

        return Task.CompletedTask;
    }
}
