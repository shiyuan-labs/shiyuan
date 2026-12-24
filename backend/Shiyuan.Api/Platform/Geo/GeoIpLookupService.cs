using System.Collections.Concurrent;
using System.Globalization;
using System.Net;
using System.Net.Http.Json;
using System.Net.Sockets;

namespace Shiyuan.Api.Platform.Geo;

/// <summary>
/// Best-effort IP country lookup for registration/login audit details.
/// Prefers CDN headers, falls back to ipwho.is with a short timeout. Private or
/// loopback addresses never leave the server, and failures degrade to "未知".
/// </summary>
public sealed class GeoIpLookupService(IHttpClientFactory httpClientFactory, IConfiguration configuration)
{
    private static readonly ConcurrentDictionary<string, string> Cache = new();
    private static readonly Dictionary<string, string> CountryNames = new(StringComparer.OrdinalIgnoreCase)
    {
        ["CN"] = "中国",
        ["HK"] = "中国香港",
        ["MO"] = "中国澳门",
        ["TW"] = "中国台湾",
        ["US"] = "美国",
        ["JP"] = "日本",
        ["KR"] = "韩国",
        ["SG"] = "新加坡",
        ["GB"] = "英国",
        ["DE"] = "德国",
        ["FR"] = "法国",
        ["CA"] = "加拿大",
        ["AU"] = "澳大利亚",
        ["RU"] = "俄罗斯",
        ["IN"] = "印度",
        ["BR"] = "巴西",
        ["NL"] = "荷兰",
        ["TH"] = "泰国",
        ["MY"] = "马来西亚",
        ["VN"] = "越南",
        ["PH"] = "菲律宾",
        ["ID"] = "印度尼西亚",
        ["AE"] = "阿联酋",
        ["IT"] = "意大利",
        ["ES"] = "西班牙",
        ["CH"] = "瑞士",
        ["SE"] = "瑞典",
        ["NZ"] = "新西兰",
    };

    public async Task<string> ResolveCountryAsync(string? ipAddress, HttpContext? context, CancellationToken cancellationToken = default)
    {
        var headerCode = ReadCountryHeader(context);
        if (!string.IsNullOrWhiteSpace(headerCode))
        {
            return CountryName(headerCode);
        }

        if (string.IsNullOrWhiteSpace(ipAddress) || !IPAddress.TryParse(ipAddress, out var address))
        {
            return "未知";
        }
        if (address.IsIPv4MappedToIPv6)
        {
            address = address.MapToIPv4();
        }
        if (IPAddress.IsLoopback(address))
        {
            return "本地/内网";
        }
        if (IsPrivate(address))
        {
            return "内网";
        }

        var key = address.ToString();
        if (Cache.TryGetValue(key, out var cached)) return cached;

        if (!configuration.GetValue("GeoIp:EnableLookup", true))
        {
            Cache[key] = "未知";
            return "未知";
        }

        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);
            timeout.CancelAfter(TimeSpan.FromMilliseconds(1500));
            var client = httpClientFactory.CreateClient();
            var result = await client.GetFromJsonAsync<GeoIpResponse>(
                $"https://ipwho.is/{Uri.EscapeDataString(key)}?fields=success,country",
                timeout.Token);
            var name = result is { Success: true } && !string.IsNullOrWhiteSpace(result.Country)
                ? result.Country
                : "未知";
            Cache[key] = name;
            return name;
        }
        catch
        {
            Cache[key] = "未知";
            return "未知";
        }
    }

    private static string? ReadCountryHeader(HttpContext? context)
    {
        if (context is null) return null;
        foreach (var name in new[] { "CF-IPCountry", "X-Country-Code", "X-Geo-Country", "X-Real-Country" })
        {
            var value = context.Request.Headers[name].FirstOrDefault()?.Trim();
            if (!string.IsNullOrWhiteSpace(value) && !string.Equals(value, "XX", StringComparison.OrdinalIgnoreCase))
            {
                return value;
            }
        }
        return null;
    }

    private static string CountryName(string code)
    {
        var normalized = code.Trim().ToUpperInvariant();
        if (CountryNames.TryGetValue(normalized, out var chinese)) return chinese;
        try
        {
            return new RegionInfo(normalized).EnglishName;
        }
        catch
        {
            return normalized;
        }
    }

    private static bool IsPrivate(IPAddress address)
    {
        if (address.AddressFamily == AddressFamily.InterNetworkV6)
        {
            return address.IsIPv6LinkLocal || address.IsIPv6SiteLocal || address.Equals(IPAddress.IPv6None);
        }
        if (address.AddressFamily != AddressFamily.InterNetwork) return true;

        var bytes = address.GetAddressBytes();
        return bytes[0] switch
        {
            10 => true,
            127 => true,
            169 when bytes[1] == 254 => true,
            172 when bytes[1] >= 16 && bytes[1] <= 31 => true,
            192 when bytes[1] == 168 => true,
            100 when bytes[1] >= 64 && bytes[1] <= 127 => true,
            _ => false
        };
    }

    private sealed record GeoIpResponse(bool Success, string? Country);
}
