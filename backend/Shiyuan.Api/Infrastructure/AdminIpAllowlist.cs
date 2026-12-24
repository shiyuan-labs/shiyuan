using System.Net;
using System.Net.Sockets;
using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Data;
using Shiyuan.Api.Platform.Cache;

namespace Shiyuan.Api.Infrastructure;

/// <summary>
/// Parses the admin IP allowlist and checks a forwarded client address.
/// The emergency switch (<c>Security:AdminIpAllowlistDisabled</c>) bypasses
/// the database setting so an operator cannot be locked out permanently.
/// </summary>
public static class AdminIpAllowlistPolicy
{
    public static bool IsEnabled(IConfiguration configuration)
        => !configuration.GetValue<bool>("Security:AdminIpAllowlistDisabled");

    public static string Normalize(string? value)
        => (value ?? string.Empty)
            .Split([',', ';', '\n', '\r'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Distinct(StringComparer.OrdinalIgnoreCase)
            .Aggregate(string.Empty, (current, item) => current.Length == 0 ? item : $"{current}\n{item}");

    public static string? Validate(string? cidrs, bool enabled)
    {
        var normalized = Normalize(cidrs);
        if (!enabled)
        {
            return null;
        }

        if (normalized.Length == 0)
        {
            return "启用后台 IP 白名单时至少需要填写一个 IP 或 CIDR";
        }

        foreach (var entry in normalized.Split('\n', StringSplitOptions.RemoveEmptyEntries))
        {
            if (!TryParseEntry(entry, out _))
            {
                return $"IP 或 CIDR 格式不正确：{entry}";
            }
        }

        return null;
    }

    public static bool IsAllowed(string? remoteAddress, string? cidrs)
    {
        if (string.IsNullOrWhiteSpace(remoteAddress)
            || !IPAddress.TryParse(remoteAddress.Trim(), out var address))
        {
            return false;
        }

        address = NormalizeAddress(address);
        foreach (var entry in Normalize(cidrs).Split('\n', StringSplitOptions.RemoveEmptyEntries))
        {
            if (!TryParseEntry(entry, out var network))
            {
                continue;
            }

            if (Matches(address, network.Address, network.PrefixLength))
            {
                return true;
            }
        }

        return false;
    }

    public static bool IsLoopback(string? remoteAddress)
    {
        if (!IPAddress.TryParse(remoteAddress, out var address))
        {
            return false;
        }

        address = NormalizeAddress(address);
        return IPAddress.IsLoopback(address);
    }

    private static bool TryParseEntry(string entry, out (IPAddress Address, int PrefixLength) network)
    {
        network = default;
        var parts = entry.Split('/', 2, StringSplitOptions.TrimEntries);
        if (!IPAddress.TryParse(parts[0], out var address))
        {
            return false;
        }

        address = NormalizeAddress(address);
        var maxPrefix = address.AddressFamily == AddressFamily.InterNetwork ? 32 : 128;
        var prefix = maxPrefix;
        if (parts.Length == 2
            && (!int.TryParse(parts[1], out prefix) || prefix < 0 || prefix > maxPrefix))
        {
            return false;
        }

        network = (address, prefix);
        return true;
    }

    private static IPAddress NormalizeAddress(IPAddress address)
        => address.IsIPv4MappedToIPv6 ? address.MapToIPv4() : address;

    private static bool Matches(IPAddress address, IPAddress network, int prefixLength)
    {
        if (address.AddressFamily != network.AddressFamily)
        {
            return false;
        }

        var addressBytes = address.GetAddressBytes();
        var networkBytes = network.GetAddressBytes();
        var fullBytes = prefixLength / 8;
        var remainingBits = prefixLength % 8;
        for (var index = 0; index < fullBytes; index++)
        {
            if (addressBytes[index] != networkBytes[index])
            {
                return false;
            }
        }

        if (remainingBits == 0)
        {
            return true;
        }

        var mask = (byte)(0xff << (8 - remainingBits));
        return (addressBytes[fullBytes] & mask) == (networkBytes[fullBytes] & mask);
    }
}

public sealed class AdminIpAllowlistMiddleware(
    RequestDelegate next,
    IConfiguration configuration,
    ICacheService cache,
    ILogger<AdminIpAllowlistMiddleware> logger)
{
    private const string CacheKey = "security:admin-ip-allowlist";
    private static readonly TimeSpan CacheTtl = TimeSpan.FromSeconds(20);

    public async Task InvokeAsync(HttpContext context)
    {
        if (!ShouldCheck(context.Request))
        {
            await next(context);
            return;
        }

        if (!AdminIpAllowlistPolicy.IsEnabled(configuration))
        {
            await next(context);
            return;
        }

        var remoteAddress = context.Connection.RemoteIpAddress?.ToString() ?? string.Empty;
        var settings = await GetSettingsAsync(context);
        if (settings is null || !settings.Enabled)
        {
            await next(context);
            return;
        }

        if (AdminIpAllowlistPolicy.IsAllowed(remoteAddress, settings.Cidrs))
        {
            await next(context);
            return;
        }

        logger.LogWarning("Blocked admin access from {RemoteAddress} to {Path}", remoteAddress, context.Request.Path);
        context.Response.StatusCode = StatusCodes.Status403Forbidden;
        await context.Response.WriteAsJsonAsync(new { message = "当前 IP 不在后台访问白名单内" });
    }

    private static bool ShouldCheck(HttpRequest request)
    {
        if (request.Path.StartsWithSegments("/api/admin")
            || request.Path.StartsWithSegments("/api/auth/admin-login")
            || request.Path.StartsWithSegments("/api/auth/admin-verification-code")
            || request.Path.StartsWithSegments("/api/auth/admin-ip-check"))
        {
            return true;
        }

        if (request.Path.StartsWithSegments("/api/auth/refresh")
            && string.Equals(request.Query["scope"].ToString().Trim(), "admin", StringComparison.OrdinalIgnoreCase))
        {
            return true;
        }

        return false;
    }

    private async Task<AdminIpAllowlistSnapshot?> GetSettingsAsync(HttpContext context)
    {
        if (cache.TryGet<AdminIpAllowlistSnapshot>(CacheKey, out var cached) && cached is not null)
        {
            return cached;
        }

        try
        {
            var db = context.RequestServices.GetRequiredService<AppDbContext>();
            var settings = await db.LoginSecuritySettings.AsNoTracking()
                .OrderBy(item => item.Id)
                .FirstOrDefaultAsync();
            var snapshot = new AdminIpAllowlistSnapshot(
                settings?.AdminIpAllowlistEnabled ?? false,
                settings?.AdminIpAllowlistCidrs ?? string.Empty);
            cache.Set(CacheKey, snapshot, CacheTtl);
            return snapshot;
        }
        catch (Exception exception)
        {
            // Fail open on a transient database error; the emergency switch
            // and the 1Panel auth_request still provide defence in depth.
            logger.LogError(exception, "Unable to load the admin IP allowlist; allowing this request");
            return null;
        }
    }

    private sealed record AdminIpAllowlistSnapshot(bool Enabled, string Cidrs);
}
