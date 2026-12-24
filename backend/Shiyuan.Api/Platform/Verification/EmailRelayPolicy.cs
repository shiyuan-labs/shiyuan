using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Platform.Verification;

public static class EmailRelayPolicy
{
    public const string StatusAvailable = "available";
    public const string StatusDisabled = "disabled";
    public const string StatusFault = "fault";
    public const string StatusLimit = "limit";

    public static TimeZoneInfo ResolveTimeZone(string? id)
    {
        try
        {
            return TimeZoneInfo.FindSystemTimeZoneById(string.IsNullOrWhiteSpace(id) ? "Asia/Shanghai" : id);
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

    public static DateTime GetDayStartUtc(DateTime utcNow, TimeZoneInfo zone)
    {
        var utc = DateTime.SpecifyKind(utcNow, DateTimeKind.Utc);
        var localNow = TimeZoneInfo.ConvertTimeFromUtc(utc, zone);
        var localStart = DateTime.SpecifyKind(localNow.Date, DateTimeKind.Unspecified);
        return TimeZoneInfo.ConvertTimeToUtc(localStart, zone);
    }

    public static DateTime NextDailyResetUtc(DateTime utcNow, TimeZoneInfo zone)
    {
        var utc = DateTime.SpecifyKind(utcNow, DateTimeKind.Utc);
        var localNow = TimeZoneInfo.ConvertTimeFromUtc(utc, zone);
        var nextLocalDate = DateTime.SpecifyKind(localNow.Date.AddDays(1), DateTimeKind.Unspecified);
        return TimeZoneInfo.ConvertTimeToUtc(nextLocalDate, zone);
    }

    /// <summary>
    /// Resolves the inclusive start of a history range in UTC. The current local
    /// day always counts as day one; <c>all</c> returns <c>null</c>.
    /// </summary>
    public static DateTime? GetRangeStartUtc(DateTime utcNow, TimeZoneInfo zone, string? range)
    {
        var days = (range ?? string.Empty).Trim().ToLowerInvariant() switch
        {
            "7" or "7d" => 7,
            "15" or "15d" => 15,
            "30" or "30d" => 30,
            "all" => 0,
            _ => 7
        };
        if (days == 0)
        {
            return null;
        }

        var utc = DateTime.SpecifyKind(utcNow, DateTimeKind.Utc);
        var localNow = TimeZoneInfo.ConvertTimeFromUtc(utc, zone);
        var localStart = DateTime.SpecifyKind(localNow.Date.AddDays(-(days - 1)), DateTimeKind.Unspecified);
        return TimeZoneInfo.ConvertTimeToUtc(localStart, zone);
    }

    public static bool IsAtDailyLimit(EmailRelayProvider provider, int todaySent)
        => provider.DailyLimit > 0 && todaySent >= provider.DailyLimit;

    public static (string Status, string Text) GetStatus(EmailRelayProvider provider, int todaySent, DateTime utcNow)
    {
        if (!provider.IsEnabled)
        {
            return (StatusDisabled, "已停用");
        }

        if (provider.DisabledUntil.HasValue && provider.DisabledUntil.Value > utcNow)
        {
            return (StatusFault, "异常停用");
        }

        if (IsAtDailyLimit(provider, todaySent))
        {
            return (StatusLimit, "已达上限");
        }

        return (StatusAvailable, "可用");
    }
}
