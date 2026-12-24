using System.Security.Cryptography;
using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Platform.Growth;

public sealed record CheckInResult(
    bool AlreadyCheckedIn,
    int BaseStars,
    int BonusStars,
    decimal BaseExperience,
    decimal BonusExperience,
    int Streak,
    decimal WalletBalance,
    decimal CheckInCoinBalance,
    decimal Experience,
    int Level);

public sealed class CheckInService(UserGrowthService growth, ILogger<CheckInService> logger)
{
    private static readonly TimeZoneInfo GrowthTimeZone = ResolveTimeZone("Asia/Shanghai");

    public static DateOnly Today()
        => DateOnly.FromDateTime(TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, GrowthTimeZone));

    public async Task<CheckInResult> CheckInAsync(
        AppDbContext db,
        User user,
        CancellationToken cancellationToken = default)
    {
        await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
        if (db.Database.ProviderName?.Contains("Npgsql", StringComparison.OrdinalIgnoreCase) == true)
        {
            var lockKey = $"payment:user:{user.Id}";
            await db.Database.ExecuteSqlInterpolatedAsync(
                $"SELECT pg_advisory_xact_lock(hashtextextended({lockKey}, 0))",
                cancellationToken);
        }

        var today = Today();
        var existing = await db.UserCheckIns.AsNoTracking()
            .FirstOrDefaultAsync(x => x.UserId == user.Id && x.CheckInDate == today, cancellationToken);
        if (existing is not null)
        {
            await transaction.CommitAsync(cancellationToken);
            return new CheckInResult(
                true,
                existing.RewardStars,
                existing.BonusStars,
                existing.Experience,
                existing.BonusExperience,
                existing.Streak,
                user.WalletBalance,
                user.CheckInCoinBalance,
                user.Experience,
                user.Level);
        }

        var streak = user.LastCheckInDate == today.AddDays(-1)
            ? Math.Max(1, user.CheckInStreak + 1)
            : 1;

        var roll = RandomNumberGenerator.GetInt32(0, 10_000);
        var baseStars = roll < 8_800 ? 1 : roll < 9_400 ? 2 : roll < 9_800 ? 3 : 4;
        var bonusStars = streak == 30 ? 5 : 0;
        var bonusExperience = streak switch
        {
            7 => 2m,
            15 => 5m,
            30 => 8m,
            _ => 0m
        };
        var baseExperience = 10m;
        var totalStars = baseStars + bonusStars;
        var totalExperience = baseExperience + bonusExperience;
        var now = DateTime.UtcNow;

        user.CheckInCoinBalance += totalStars;
        user.CheckInStreak = streak;
        user.LastCheckInDate = today;
        db.UserCheckIns.Add(new UserCheckIn
        {
            UserId = user.Id,
            CheckInDate = today,
            RewardStars = baseStars,
            BonusStars = bonusStars,
            Experience = baseExperience,
            BonusExperience = bonusExperience,
            Streak = streak,
            CreatedAt = now
        });
        db.WalletTransactions.Add(new WalletTransaction
        {
            UserId = user.Id,
            Amount = 0m,
            BalanceAfter = user.WalletBalance,
            CheckInCoinAmount = totalStars,
            CheckInCoinBalanceAfter = user.CheckInCoinBalance,
            Type = WalletTransactionType.CheckIn,
            ReferenceType = "CheckIn",
            ReferenceId = today.ToString("yyyy-MM-dd"),
            ReferenceNo = $"CHECKIN-{today:yyyyMMdd}",
            IdempotencyKey = $"checkin:{user.Id}:{today:yyyyMMdd}:stars",
            Note = bonusStars > 0
                ? $"每日签到奖励 {baseStars} 签到币，连续签到 30 天额外 {bonusStars} 签到币"
                : $"每日签到奖励 {baseStars} 签到币",
            CreatedAt = now
        });

        await growth.ApplyAsync(
            db,
            user,
            totalExperience,
            "CheckIn",
            "CheckIn",
            today.ToString("yyyy-MM-dd"),
            $"checkin:{user.Id}:{today:yyyyMMdd}:xp",
            bonusExperience > 0
                ? $"每日签到 +{baseExperience:F0} 经验，连续签到 {streak} 天额外 +{bonusExperience:F0} 经验"
                : $"每日签到 +{baseExperience:F0} 经验",
            cancellationToken);

        try
        {
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        catch (DbUpdateException exception)
        {
            logger.LogWarning(exception, "Check-in race detected for user {UserId}", user.Id);
            var saved = await db.UserCheckIns.AsNoTracking()
                .FirstOrDefaultAsync(x => x.UserId == user.Id && x.CheckInDate == today, cancellationToken);
            if (saved is null) throw;
            db.ChangeTracker.Clear();
            var refreshed = await db.Users.AsNoTracking().FirstAsync(x => x.Id == user.Id, cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            return new CheckInResult(
                true,
                saved.RewardStars,
                saved.BonusStars,
                saved.Experience,
                saved.BonusExperience,
                saved.Streak,
                refreshed.WalletBalance,
                refreshed.CheckInCoinBalance,
                refreshed.Experience,
                refreshed.Level);
        }

        return new CheckInResult(
            false,
            baseStars,
            bonusStars,
            baseExperience,
            bonusExperience,
            streak,
            user.WalletBalance,
            user.CheckInCoinBalance,
            user.Experience,
            user.Level);
    }

    private static TimeZoneInfo ResolveTimeZone(string id)
    {
        try
        {
            return TimeZoneInfo.FindSystemTimeZoneById(id);
        }
        catch (TimeZoneNotFoundException)
        {
            return TimeZoneInfo.Utc;
        }
        catch (InvalidTimeZoneException)
        {
            return TimeZoneInfo.Utc;
        }
    }
}
