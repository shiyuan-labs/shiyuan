using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Platform.Notifications;

internal static class NotificationWriter
{
    public static async Task WriteAsync(
        AppDbContext db,
        Guid eventId,
        Notice notice,
        CancellationToken cancellationToken)
    {
        if (await db.Notices.AnyAsync(x => x.EventId == eventId, cancellationToken))
        {
            return;
        }

        notice.EventId = eventId;
        notice.Kind = NoticeKind.System;
        db.Notices.Add(notice);
        await db.SaveChangesAsync(cancellationToken);
    }
}
