using System.Text.Json;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Platform.Outbox;

namespace Shiyuan.Api.Platform.Notifications;

public sealed class DeliveryOpenedNotificationHandler(AppDbContext db) : IOutboxHandler
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public string EventType => NotificationEventTypes.DeliveryOpened;

    public async Task HandleAsync(Guid eventId, string payload, CancellationToken cancellationToken)
    {
        var message = JsonSerializer.Deserialize<DeliveryOpenedNotification>(payload, JsonOptions);
        if (message is null) return;

        await NotificationWriter.WriteAsync(db, eventId, new Notice
        {
            UserId = message.UserId,
            Title = "交付凭证已生成",
            Summary = "资源交付链接已发放",
            Content = $"「{message.ResourceTitle}」的网盘链接与提取码已生成，可在资源详情或订单中查看。请及时保存。",
            LinkUrl = $"/resources/{Uri.EscapeDataString(message.ResourceSlug)}",
            Level = NoticeLevel.Success,
            TargetScope = "User",
            IsActive = true
        }, cancellationToken);
    }
}
