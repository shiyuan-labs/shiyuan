using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static bool IsTicketVisibleToUser(CustomerServiceTicket ticket, DateTime now)
    {
        return ticket.Status != TicketStatus.Closed
            || (ticket.ResolvedAt ?? ticket.UpdatedAt) > now.AddDays(-3);
    }

    private static bool CanEditTicket(CustomerServiceTicket ticket)
    {
        return ticket.Status == TicketStatus.Open && ticket.HandledAt is null;
    }

    private static string TicketStatusText(TicketStatus status) => status switch
    {
        TicketStatus.Open => "待处理",
        TicketStatus.Processing => "处理中",
        TicketStatus.Resolved => "已解决",
        TicketStatus.Closed => "已关闭",
        _ => status.ToString()
    };

    private static object ToTicketMessageDto(TicketMessage message) => new
    {
        message.Id,
        message.TicketId,
        senderRole = message.SenderRole,
        message.SenderName,
        message.Content,
        message.CreatedAt
    };

    private static object ToTicketStatusHistoryDto(TicketStatusHistory history) => new
    {
        history.Id,
        history.TicketId,
        fromStatus = history.FromStatus.ToString(),
        toStatus = history.ToStatus.ToString(),
        changedByRole = history.ChangedByRole,
        history.ChangedByName,
        history.Note,
        history.CreatedAt
    };

    private static async Task<object> BuildUserTicketDetailAsync(AppDbContext db, CustomerServiceTicket ticket)
    {
        var messages = await db.TicketMessages.AsNoTracking()
            .Where(x => x.TicketId == ticket.Id)
            .OrderBy(x => x.CreatedAt)
            .ThenBy(x => x.Id)
            .ToListAsync();
        var statusHistory = await db.TicketStatusHistories.AsNoTracking()
            .Where(x => x.TicketId == ticket.Id)
            .OrderBy(x => x.CreatedAt)
            .ThenBy(x => x.Id)
            .ToListAsync();
        var orderMap = ticket.OrderId.HasValue
            ? await LoadOrderNumberMapAsync(db, new[] { ticket.OrderId.Value })
            : new Dictionary<int, OrderLinkInfo>();

        return new
        {
            ticket = ToTicketDto(ticket, orderMap),
            canEdit = CanEditTicket(ticket),
            messages = messages.Select(ToTicketMessageDto),
            statusHistory = statusHistory.Select(ToTicketStatusHistoryDto)
        };
    }

    private static async Task<object> BuildAdminTicketDetailAsync(AppDbContext db, CustomerServiceTicket ticket)
    {
        var user = await db.Users.AsNoTracking()
            .Where(x => x.Id == ticket.UserId)
            .Select(x => new { x.Id, x.Name, x.Email })
            .FirstOrDefaultAsync();
        var messages = await db.TicketMessages.AsNoTracking()
            .Where(x => x.TicketId == ticket.Id)
            .OrderBy(x => x.CreatedAt)
            .ThenBy(x => x.Id)
            .ToListAsync();
        var statusHistory = await db.TicketStatusHistories.AsNoTracking()
            .Where(x => x.TicketId == ticket.Id)
            .OrderBy(x => x.CreatedAt)
            .ThenBy(x => x.Id)
            .ToListAsync();
        var orderMap = ticket.OrderId.HasValue
            ? await LoadOrderNumberMapAsync(db, new[] { ticket.OrderId.Value })
            : new Dictionary<int, OrderLinkInfo>();
        var order = ticket.OrderId.HasValue
            ? await db.Orders.AsNoTracking().Include(x => x.Items).FirstOrDefaultAsync(x => x.Id == ticket.OrderId.Value)
            : null;
        var resourceIds = order?.Items
            .Where(x => x.ResourceItemId.HasValue)
            .Select(x => x.ResourceItemId!.Value)
            .Distinct()
            .ToArray() ?? Array.Empty<int>();
        var resources = resourceIds.Length == 0
            ? new List<object>()
            : (await db.Resources.AsNoTracking().Where(x => resourceIds.Contains(x.Id)).ToListAsync())
                .OrderBy(x => Array.IndexOf(resourceIds, x.Id))
                .Select(x => (object)new { x.Id, x.Title, x.Slug, x.CoverImage, x.Price })
                .ToList();

        return new
        {
            ticket = ToTicketDto(ticket, orderMap),
            user,
            order = order is null ? null : ToOrderDto(order, null, user?.Name, user?.Email, true),
            resources,
            messages = messages.Select(ToTicketMessageDto),
            statusHistory = statusHistory.Select(ToTicketStatusHistoryDto)
        };
    }
}
