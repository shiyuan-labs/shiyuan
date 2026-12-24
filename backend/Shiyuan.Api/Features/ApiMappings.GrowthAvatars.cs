using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Contracts;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Infrastructure;
using Shiyuan.Api.Platform.Growth;
using Shiyuan.Api.Platform.Storage;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static object BuildGrowthDto(User user, UserCheckIn? todayCheckIn)
    {
        var level = UserLeveling.LevelForExperience(user.Experience);
        var currentLevelXp = UserLeveling.TotalExperienceForLevel(level);
        var nextLevelXp = level >= UserLeveling.MaxLevel
            ? currentLevelXp
            : UserLeveling.TotalExperienceForLevel(level + 1);
        var xpIntoLevel = Math.Max(0, user.Experience - currentLevelXp);
        var nextLevelCost = level >= UserLeveling.MaxLevel ? 0 : Math.Max(0, nextLevelXp - currentLevelXp);
        var progress = level >= UserLeveling.MaxLevel || nextLevelCost == 0
            ? 100d
            : Math.Round((double)(xpIntoLevel / nextLevelCost * 100), 1);

        return new
        {
            level,
            experience = user.Experience,
            maxLevel = UserLeveling.MaxLevel,
            currentLevelXp,
            nextLevelXp,
            xpIntoLevel,
            nextLevelCost,
            progressPercent = Math.Clamp(progress, 0, 100),
            streak = user.CheckInStreak,
            checkedInToday = todayCheckIn is not null,
            todayRewardStars = todayCheckIn is null ? 0 : todayCheckIn.RewardStars + todayCheckIn.BonusStars,
            todayBonusStars = todayCheckIn?.BonusStars ?? 0,
            lastCheckInDate = user.LastCheckInDate?.ToString("yyyy-MM-dd")
        };
    }

    private static void MapAccountGrowthApi(RouteGroupBuilder account)
    {
        account.MapGet("/growth", async (HttpContext context, AppDbContext db, CheckInService checkIn) =>
        {
            var userId = context.User.GetUserId();
            var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(x => x.Id == userId);
            if (user is null) return Results.NotFound();
            var today = CheckInService.Today();
            var todayCheckIn = await db.UserCheckIns.AsNoTracking()
                .FirstOrDefaultAsync(x => x.UserId == userId && x.CheckInDate == today);
            return Results.Ok(BuildGrowthDto(user, todayCheckIn));
        });

        account.MapPost("/check-in", async (HttpContext context, AppDbContext db, CheckInService checkIn) =>
        {
            var userId = context.User.GetUserId();
            var user = await db.Users.FirstOrDefaultAsync(x => x.Id == userId);
            if (user is null) return Results.NotFound();
            if (user.BannedAt.HasValue)
                return Results.BadRequest(new { message = "账号封禁期间不能签到" });

            var result = await checkIn.CheckInAsync(db, user, context.RequestAborted);
            var today = CheckInService.Today();
            var todayCheckIn = await db.UserCheckIns.AsNoTracking()
                .FirstOrDefaultAsync(x => x.UserId == userId && x.CheckInDate == today);
            return Results.Ok(new
            {
                alreadyCheckedIn = result.AlreadyCheckedIn,
                baseStars = result.BaseStars,
                bonusStars = result.BonusStars,
                totalStars = result.BaseStars + result.BonusStars,
                baseExperience = result.BaseExperience,
                bonusExperience = result.BonusExperience,
                totalExperience = result.BaseExperience + result.BonusExperience,
                streak = result.Streak,
                walletBalance = result.WalletBalance,
                checkInCoinBalance = result.CheckInCoinBalance,
                growth = BuildGrowthDto(user, todayCheckIn)
            });
        });

        account.MapGet("/avatars", async (HttpContext context, AppDbContext db) =>
        {
            var userId = context.User.GetUserId();
            var user = await db.Users.AsNoTracking().FirstOrDefaultAsync(x => x.Id == userId);
            if (user is null) return Results.NotFound();
            var vip = await GetActiveVipAsync(db, userId);
            return Results.Ok(new
            {
                builtIns = AvatarCatalog.BuiltIns,
                frames = AvatarCatalog.Frames.Select(frame => new
                {
                    frame.Key,
                    frame.Name,
                    frame.Kind,
                    frame.VipOnly,
                    available = !frame.VipOnly || vip is not null
                }),
                current = new
                {
                    avatarType = user.AvatarType.ToString(),
                    avatarKey = user.AvatarKey,
                    avatarUrl = user.AvatarUrl,
                    pendingAvatarUrl = user.PendingAvatarUrl,
                    avatarReviewStatus = user.AvatarReviewStatus.ToString(),
                    avatarReviewReason = user.AvatarReviewReason,
                    avatarFrameKey = AvatarCatalog.ResolveFrameKey(user.AvatarFrameKey, user.Level, vip is not null),
                    avatarFrameSelectedKey = AvatarCatalog.ResolveSelectedFrameKey(user.AvatarFrameKey, vip is not null),
                    defaultAvatarFrameKey = AvatarCatalog.DefaultFrameKey(user.Level, vip is not null),
                    level = UserLeveling.LevelForExperience(user.Experience),
                    experience = user.Experience,
                    isVip = vip is not null
                }
            });
        });

        account.MapPut("/avatar/builtin", async (
            BuiltInAvatarRequest request,
            HttpContext context,
            AppDbContext db,
            IStorageService storage) =>
        {
            var userId = context.User.GetUserId();
            var user = await db.Users.FirstOrDefaultAsync(x => x.Id == userId);
            if (user is null) return Results.NotFound();
            if (user.BannedAt.HasValue)
                return Results.BadRequest(new { message = "账号封禁期间不能修改头像" });

            var avatar = AvatarCatalog.FindAvatar(request.AvatarKey);
            if (avatar is null)
                return Results.BadRequest(new { message = "头像不存在" });

            await DeleteStoredFileAsync(storage, user.AvatarUrl, context.RequestAborted);
            await DeleteStoredFileAsync(storage, user.PendingAvatarUrl, context.RequestAborted);
            user.AvatarType = UserAvatarType.BuiltIn;
            user.AvatarKey = avatar.Key;
            user.AvatarUrl = avatar.Url;
            user.AvatarReviewStatus = ModerationStatus.Approved;
            user.AvatarReviewReason = string.Empty;
            user.PendingAvatarUrl = string.Empty;
            user.PendingAvatarHash = string.Empty;
            user.AvatarSubmittedAt = null;
            await db.SaveChangesAsync(context.RequestAborted);
            return Results.Ok(new { avatarType = user.AvatarType.ToString(), avatarKey = user.AvatarKey, avatarUrl = user.AvatarUrl });
        });

        account.MapGet("/leaderboard", async (HttpContext context, AppDbContext db) =>
        {
            var userId = context.User.GetUserId();
            var baseQuery = db.Users.AsNoTracking().Where(x => x.DisabledAt == null);
            var totalUsers = await baseQuery.CountAsync();
            var top = await baseQuery
                .OrderByDescending(x => x.Experience)
                .ThenBy(x => x.CreatedAt)
                .ThenBy(x => x.Name)
                .Take(50)
                .Select(x => new
                {
                    x.Id,
                    x.Name,
                    x.Experience,
                    x.CreatedAt,
                    x.AvatarUrl,
                    x.AvatarType,
                    x.AvatarKey,
                    x.AvatarFrameKey
                })
                .ToListAsync();

            var me = await baseQuery
                .Where(x => x.Id == userId)
                .Select(x => new { x.Experience, x.CreatedAt, x.Name })
                .FirstOrDefaultAsync();
            var myRank = 0;
            if (me is not null)
            {
                myRank = 1 + (await baseQuery.CountAsync(x => x.Experience > me.Experience
                    || (x.Experience == me.Experience && x.CreatedAt < me.CreatedAt)));
                var tiedNames = await baseQuery
                    .Where(x => x.Experience == me.Experience && x.CreatedAt == me.CreatedAt)
                    .Select(x => x.Name)
                    .ToListAsync();
                myRank += tiedNames.Count(name => string.Compare(name, me.Name, StringComparison.Ordinal) < 0);
            }
            var vipUserIds = await GetActiveVipUserIdsAsync(db, top.Select(x => x.Id).ToArray());

            return Results.Ok(new
            {
                myRank,
                totalUsers,
                items = top.Select((entry, index) =>
                {
                    var level = UserLeveling.LevelForExperience(entry.Experience);
                    var isVip = vipUserIds.Contains(entry.Id);
                    return new
                    {
                        rank = index + 1,
                        id = entry.Id,
                        name = entry.Name,
                        level,
                        experience = entry.Experience,
                        avatarUrl = entry.AvatarUrl,
                        avatarType = entry.AvatarType.ToString(),
                        avatarKey = entry.AvatarKey,
                        isVip,
                        avatarFrameKey = AvatarCatalog.ResolveFrameKey(entry.AvatarFrameKey, level, isVip)
                    };
                })
            });
        });

        account.MapPut("/avatar/frame", async (
            AvatarFrameRequest request,
            HttpContext context,
            AppDbContext db) =>
        {
            var userId = context.User.GetUserId();
            var user = await db.Users.FirstOrDefaultAsync(x => x.Id == userId);
            if (user is null) return Results.NotFound();

            var key = request.FrameKey?.Trim() ?? string.Empty;
            if (key.Length == 0)
            {
                user.AvatarFrameKey = string.Empty;
                await db.SaveChangesAsync(context.RequestAborted);
                return Results.Ok(new { avatarFrameKey = string.Empty });
            }

            var frame = AvatarCatalog.FindFrame(key);
            if (frame is null)
                return Results.BadRequest(new { message = "头像框不存在" });
            if (frame.VipOnly)
            {
                var vip = await GetActiveVipAsync(db, userId);
                if (vip is null)
                    return Results.BadRequest(new { message = "该头像框仅限 VIP 使用" });
            }

            user.AvatarFrameKey = frame.Key;
            await db.SaveChangesAsync(context.RequestAborted);
            return Results.Ok(new { avatarFrameKey = user.AvatarFrameKey });
        });
    }
}
