using System.Text.Json;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Platform.Outbox;

namespace Shiyuan.Api.Platform.Notifications;

public sealed class RefundApprovedNotificationHandler(AppDbContext db) : IOutboxHandler
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public string EventType => NotificationEventTypes.RefundApproved;

    public async Task HandleAsync(Guid eventId, string payload, CancellationToken cancellationToken)
    {
        var message = JsonSerializer.Deserialize<RefundApprovedNotification>(payload, JsonOptions);
        if (message is null) return;

        await NotificationWriter.WriteAsync(db, eventId, new Notice
        {
            UserId = message.UserId,
            Title = "退款已到账",
            Summary = "订单退款已审核通过",
            Content = message.CheckInCoinAmount > 0m
                ? $"订单 {message.OrderNo} 的退款已到账：星币 {message.Amount:F2}，签到币 {message.CheckInCoinAmount:F2}。"
                : $"订单 {message.OrderNo} 的退款 {message.Amount:F2} 星币已退回钱包。",
            Level = NoticeLevel.Success,
            TargetScope = "User",
            IsActive = true
        }, cancellationToken);
    }
}
