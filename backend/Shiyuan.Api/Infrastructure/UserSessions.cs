using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Data;

namespace Shiyuan.Api.Infrastructure;

public static class SessionTokens
{
    public static string CreateRefreshToken()
        => Convert.ToBase64String(RandomNumberGenerator.GetBytes(48))
            .Replace('+', '-')
            .Replace('/', '_')
            .TrimEnd('=');

    public static string Hash(string token)
        => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token))).ToLowerInvariant();
}

public static class UserSessionRevocation
{
    public static Task RevokeAllAsync(AppDbContext db, int userId, CancellationToken cancellationToken = default)
        => db.UserSessions
            .Where(session => session.UserId == userId && session.RevokedAt == null)
            .ExecuteUpdateAsync(
                setters => setters.SetProperty(session => session.RevokedAt, DateTime.UtcNow),
                cancellationToken);
}
