using System.Text.Json;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Platform.Outbox;

namespace Shiyuan.Api.Platform.Notifications;

public sealed class TicketRepliedNotificationHandler(AppDbContext db) : IOutboxHandler
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public string EventType => NotificationEventTypes.TicketReplied;

    public async Task HandleAsync(Guid eventId, string payload, CancellationToken cancellationToken)
    {
        var message = JsonSerializer.Deserialize<TicketRepliedNotification>(payload, JsonOptions);
        if (message is null) return;

        await NotificationWriter.WriteAsync(db, eventId, new Notice
        {
            UserId = message.UserId,
            Title = "工单有新回复",
            Summary = message.Subject,
            Content = $"你的工单「{message.Subject}」已有客服回复{(string.IsNullOrWhiteSpace(message.OrderNo) ? string.Empty : $"，关联订单 {message.OrderNo}")}。请前往个人中心查看。",
            LinkUrl = "/dashboard?tab=tickets",
            Level = NoticeLevel.Info,
            TargetScope = "User",
            IsActive = true
        }, cancellationToken);
    }
}
