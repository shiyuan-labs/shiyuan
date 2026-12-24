namespace Shiyuan.Api.Platform.Outbox;

public static class OutboxStatuses
{
    public const string Pending = "Pending";
    public const string Processing = "Processing";
    public const string Processed = "Processed";
    public const string Failed = "Failed";
    public const string Dead = "Dead";
}

public class OutboxMessage
{
    public long Id { get; set; }
    public Guid EventId { get; set; }
    public string EventType { get; set; } = string.Empty;
    public string Payload { get; set; } = "{}";
    public string Status { get; set; } = OutboxStatuses.Pending;
    public int RetryCount { get; set; }
    public DateTime NextRetryAt { get; set; } = DateTime.UtcNow;
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
    public DateTime? ProcessedAt { get; set; }
    public string LastError { get; set; } = string.Empty;
    public DateTime? LockedUntil { get; set; }
}
