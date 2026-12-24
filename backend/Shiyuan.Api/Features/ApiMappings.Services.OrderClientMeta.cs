using System.Text.RegularExpressions;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static void ApplyOrderClientMeta(
        Order order,
        HttpContext context,
        string? deviceModel = null,
        string? deviceFingerprint = null,
        string? location = null,
        bool locationConsent = false)
    {
        order.ClientIp = context.Connection.RemoteIpAddress?.ToString() ?? string.Empty;
        order.UserAgent = TrimTo(context.Request.Headers.UserAgent.ToString(), 500);
        order.DeviceModel = string.IsNullOrWhiteSpace(deviceModel)
            ? DetectDeviceModel(order.UserAgent)
            : TrimTo(deviceModel, 120);
        order.DeviceFingerprint = TrimTo(deviceFingerprint, 128);
        order.LocationConsent = locationConsent;
        order.Location = locationConsent ? TrimTo(location, 200) : string.Empty;
    }

    private static string TrimTo(string? value, int maxLength)
    {
        var trimmed = value?.Trim() ?? string.Empty;
        return trimmed.Length <= maxLength ? trimmed : trimmed[..maxLength];
    }

    private static string DetectDeviceModel(string userAgent)
    {
        if (string.IsNullOrWhiteSpace(userAgent)) return "未知设备";

        if (userAgent.Contains("iPhone", StringComparison.OrdinalIgnoreCase)) return "iPhone";
        if (userAgent.Contains("iPad", StringComparison.OrdinalIgnoreCase)) return "iPad";

        var android = Regex.Match(userAgent, @"Android[^;]*;\s*([^;)]+)", RegexOptions.IgnoreCase);
        if (android.Success)
        {
            var model = Regex.Replace(android.Groups[1].Value, @"\s+Build/.*$", string.Empty, RegexOptions.IgnoreCase).Trim();
            if (!string.IsNullOrWhiteSpace(model)
                && model.Length > 1
                && !model.Equals("wv", StringComparison.OrdinalIgnoreCase)
                && !model.Equals("k", StringComparison.OrdinalIgnoreCase))
                return model;
            return "Android 设备";
        }

        if (userAgent.Contains("Windows NT 10.0", StringComparison.OrdinalIgnoreCase)) return "Windows 10/11";
        if (userAgent.Contains("Windows NT", StringComparison.OrdinalIgnoreCase)) return "Windows";
        if (userAgent.Contains("Macintosh", StringComparison.OrdinalIgnoreCase)) return "macOS";
        if (userAgent.Contains("Linux", StringComparison.OrdinalIgnoreCase)) return "Linux";
        return "其他设备";
    }
}
