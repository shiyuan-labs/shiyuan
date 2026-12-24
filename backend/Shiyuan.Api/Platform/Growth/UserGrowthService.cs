using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Platform.Growth;

public sealed record ExperienceChange(
    bool Applied,
    decimal Amount,
    decimal BalanceAfter,
    int Level);

public sealed class UserGrowthService
{
    public async Task<ExperienceChange> ApplyAsync(
        AppDbContext db,
        User user,
        decimal amount,
        string type,
        string referenceType,
        string referenceId,
        string idempotencyKey,
        string note,
        CancellationToken cancellationToken = default)
    {
        if (amount == 0)
        {
            return new ExperienceChange(false, 0, user.Experience, user.Level);
        }

        var existing = await db.ExperienceTransactions.AsNoTracking()
            .FirstOrDefaultAsync(x => x.IdempotencyKey == idempotencyKey, cancellationToken);
        if (existing is not null)
        {
            return new ExperienceChange(false, existing.Amount, existing.BalanceAfter, UserLeveling.LevelForExperience(existing.BalanceAfter));
        }

        var nextExperience = Math.Max(0, user.Experience + amount);
        var actualAmount = nextExperience - user.Experience;
        user.Experience = nextExperience;
        user.Level = UserLeveling.LevelForExperience(nextExperience);

        db.ExperienceTransactions.Add(new ExperienceTransaction
        {
            UserId = user.Id,
            Amount = actualAmount,
            BalanceAfter = nextExperience,
            Type = type,
            ReferenceType = referenceType,
            ReferenceId = referenceId,
            IdempotencyKey = idempotencyKey,
            Note = note,
            CreatedAt = DateTime.UtcNow
        });

        return new ExperienceChange(true, actualAmount, nextExperience, user.Level);
    }
}
