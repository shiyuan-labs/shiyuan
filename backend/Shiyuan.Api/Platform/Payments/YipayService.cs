using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace Shiyuan.Api.Platform.Payments;

public sealed record YipayNotification(
    string OrderNo,
    decimal Amount,
    string TradeNo,
    string Status);

/// <summary>
/// 易支付（z-pay）表单跳转与异步通知签名。
/// 文档模板：参数排序拼接后追加商户 key，签名使用小写 MD5。
/// </summary>
public sealed class YipayService
{
    private readonly string _pid;
    private readonly string _key;
    private readonly string _submitUrl;
    private readonly string _notifyUrl;
    private readonly string _returnUrl;
    private readonly string _siteName;

    public YipayService(IConfiguration configuration)
    {
        _pid = configuration["Payments:Yipay:Pid"]?.Trim() ?? string.Empty;
        _key = configuration["Payments:Yipay:Key"]?.Trim() ?? string.Empty;
        _submitUrl = (configuration["Payments:Yipay:SubmitUrl"]?.Trim() ?? "https://z-pay.cn/submit.php");
        _notifyUrl = configuration["Payments:Yipay:NotifyUrl"]?.Trim() ?? string.Empty;
        _returnUrl = configuration["Payments:Yipay:ReturnUrl"]?.Trim() ?? string.Empty;
        _siteName = configuration["Payments:Yipay:Sitename"]?.Trim() ?? "拾源";
    }

    public bool IsConfigured => !string.IsNullOrWhiteSpace(_pid)
        && !string.IsNullOrWhiteSpace(_key)
        && !string.IsNullOrWhiteSpace(_submitUrl)
        && !string.IsNullOrWhiteSpace(_notifyUrl)
        && !string.IsNullOrWhiteSpace(_returnUrl);

    public string BuildPayUrl(string channelCode, string orderNo, decimal amount, string productName)
    {
        if (!IsConfigured)
        {
            throw new InvalidOperationException("易支付尚未配置");
        }

        var type = ToYipayType(channelCode);
        if (type is null)
        {
            throw new InvalidOperationException("当前支付通道未接入易支付");
        }

        var normalizedName = (productName ?? string.Empty).Trim();
        if (normalizedName.Length > 100) normalizedName = normalizedName[..100];

        var parameters = new SortedDictionary<string, string>(StringComparer.Ordinal)
        {
            ["pid"] = _pid,
            ["type"] = type,
            ["out_trade_no"] = orderNo,
            ["notify_url"] = _notifyUrl,
            ["return_url"] = AppendOrderNo(_returnUrl, orderNo),
            ["name"] = normalizedName,
            ["money"] = amount.ToString("0.00", CultureInfo.InvariantCulture),
            ["sitename"] = _siteName
        };

        var sign = Sign(parameters, _key);
        var query = string.Join("&", parameters.Select(pair =>
            $"{Uri.EscapeDataString(pair.Key)}={Uri.EscapeDataString(pair.Value)}"));
        return $"{_submitUrl}?{query}&sign={sign}&sign_type=MD5";
    }

    public bool TryVerifyNotify(IReadOnlyDictionary<string, string> parameters, out YipayNotification notification)
    {
        notification = new YipayNotification(string.Empty, 0m, string.Empty, string.Empty);
        if (!IsConfigured) return false;
        if (!parameters.TryGetValue("pid", out var pid) || !string.Equals(pid, _pid, StringComparison.Ordinal))
        {
            return false;
        }

        if (!parameters.TryGetValue("out_trade_no", out var orderNo) || string.IsNullOrWhiteSpace(orderNo)) return false;
        if (!parameters.TryGetValue("money", out var money)
            || !decimal.TryParse(money, NumberStyles.Number, CultureInfo.InvariantCulture, out var amount)) return false;
        if (!parameters.TryGetValue("sign", out var sign) || string.IsNullOrWhiteSpace(sign)) return false;

        var expected = Sign(parameters, _key);
        if (!string.Equals(expected, sign.Trim(), StringComparison.OrdinalIgnoreCase)) return false;

        var tradeNo = parameters.TryGetValue("trade_no", out var receivedTradeNo) ? receivedTradeNo : orderNo;
        var status = parameters.TryGetValue("trade_status", out var tradeStatus) ? tradeStatus : string.Empty;
        notification = new YipayNotification(orderNo, amount, tradeNo, status);
        return true;
    }

    public static bool IsPaidStatus(string status)
        => string.Equals(status, "TRADE_SUCCESS", StringComparison.OrdinalIgnoreCase)
            || string.Equals(status, "TRADE_FINISHED", StringComparison.OrdinalIgnoreCase)
            || string.Equals(status, "SUCCESS", StringComparison.OrdinalIgnoreCase);

    private static string Sign(IReadOnlyDictionary<string, string> parameters, string key)
    {
        var canonical = string.Join("&", parameters
            .Where(pair => !string.IsNullOrWhiteSpace(pair.Value))
            .Where(pair => !string.Equals(pair.Key, "sign", StringComparison.OrdinalIgnoreCase))
            .Where(pair => !string.Equals(pair.Key, "sign_type", StringComparison.OrdinalIgnoreCase))
            .OrderBy(pair => pair.Key, StringComparer.Ordinal)
            .Select(pair => $"{pair.Key}={pair.Value}"));
        var bytes = MD5.HashData(Encoding.UTF8.GetBytes(canonical + key));
        return Convert.ToHexString(bytes).ToLowerInvariant();
    }

    private static string? ToYipayType(string channelCode) => channelCode.Trim().ToLowerInvariant() switch
    {
        "alipay" => "alipay",
        "wxpay" or "wechatpay" => "wxpay",
        "qqpay" => "qqpay",
        "tenpay" => "tenpay",
        _ => null
    };

    private static string AppendOrderNo(string url, string orderNo)
    {
        var separator = url.Contains('?') ? '&' : '?';
        return $"{url}{separator}orderNo={Uri.EscapeDataString(orderNo)}";
    }
}
