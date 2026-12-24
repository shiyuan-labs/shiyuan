using System.Text.Json;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Platform.Outbox;

namespace Shiyuan.Api.Platform.Notifications;

public sealed class OrderPaidNotificationHandler(AppDbContext db) : IOutboxHandler
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public string EventType => NotificationEventTypes.OrderPaid;

    public async Task HandleAsync(Guid eventId, string payload, CancellationToken cancellationToken)
    {
        var message = JsonSerializer.Deserialize<OrderPaidNotification>(payload, JsonOptions);
        if (message is null) return;
        await WriteAsync(db, eventId, message, cancellationToken);
    }

    /// <summary>
    /// Writes the paid notification immediately (inside the payment transaction) and is also used
    /// by the outbox consumer. The event id makes the write idempotent, so the dot refreshes right
    /// after payment instead of waiting for the 5 second outbox poll.
    /// </summary>
    public static Task WriteAsync(AppDbContext db, Guid eventId, OrderPaidNotification message, CancellationToken cancellationToken)
    {
        var title = message.IsRepurchase ? "复购成功" : "支付成功";
        var summary = message.IsRepurchase ? "感谢再次购买" : "订单已支付成功";
        var content = message.IsRepurchase
            ? $"您再次购买的「{message.Title}」已支付成功。订单号：{message.OrderNo}，金额 {message.Amount:F2} 星币。"
            : $"您购买的「{message.Title}」已支付成功。订单号：{message.OrderNo}，金额 {message.Amount:F2} 星币。";

        return NotificationWriter.WriteAsync(db, eventId, new Notice
        {
            UserId = message.UserId,
            Title = title,
            Summary = summary,
            Content = content,
            Level = NoticeLevel.Success,
            TargetScope = "User",
            IsActive = true
        }, cancellationToken);
    }
}
