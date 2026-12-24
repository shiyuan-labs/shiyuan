using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Data;

namespace Shiyuan.Api.Platform.Moderation;

public static class AccountStatusService
{
    public static Task<bool> IsBannedAsync(AppDbContext db, int userId, CancellationToken cancellationToken = default)
        => db.Users.AnyAsync(x => x.Id == userId && x.BannedAt != null, cancellationToken);
}
