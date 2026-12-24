namespace Shiyuan.Api.Platform.Notifications;

public static class NotificationEventTypes
{
    public const string OrderPaid = "order.paid";
    public const string RefundApproved = "refund.approved";
    public const string DeliveryOpened = "delivery.opened";
    public const string TicketReplied = "ticket.replied";
}

public sealed record OrderPaidNotification(int UserId, string OrderNo, string Title, decimal Amount, bool IsRepurchase);
public sealed record RefundApprovedNotification(int UserId, string OrderNo, decimal Amount, decimal CheckInCoinAmount = 0m);
public sealed record DeliveryOpenedNotification(int UserId, string ResourceSlug, string ResourceTitle);
public sealed record TicketRepliedNotification(int UserId, string OrderNo, string Subject);
