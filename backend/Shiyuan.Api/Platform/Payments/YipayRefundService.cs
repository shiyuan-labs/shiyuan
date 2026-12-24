using System.Globalization;
using System.Text.Json;

namespace Shiyuan.Api.Platform.Payments;

public sealed record YipayRefundResult(bool Success, bool OutcomeUnknown, string Message);

public interface IYipayRefundService
{
    bool IsConfigured { get; }
    Task<YipayRefundResult> RefundAsync(string orderNo, string? tradeNo, decimal amountCny, CancellationToken cancellationToken = default);
}

/// <summary>
/// 易支付订单退款 API（POST /api.php?act=refund）。
/// 文档：pid + key + out_trade_no/trade_no + money，返回 JSON code/msg。
/// 该接口不返回独立的退款单号，调用方以原支付 trade_no 作为渠道追踪号。
/// </summary>
public sealed class YipayRefundService : IYipayRefundService
{
    private const int MaxMessageLength = 200;
    private readonly string _pid;
    private readonly string _key;
    private readonly string _refundUrl;
    private readonly IHttpClientFactory _httpClientFactory;

    public YipayRefundService(IConfiguration configuration, IHttpClientFactory httpClientFactory)
    {
        _pid = configuration["Payments:Yipay:Pid"]?.Trim() ?? string.Empty;
        _key = configuration["Payments:Yipay:Key"]?.Trim() ?? string.Empty;
        _refundUrl = configuration["Payments:Yipay:RefundUrl"]?.Trim() ?? string.Empty;
        _httpClientFactory = httpClientFactory;
    }

    public bool IsConfigured => !string.IsNullOrWhiteSpace(_pid)
        && !string.IsNullOrWhiteSpace(_key)
        && Uri.TryCreate(_refundUrl, UriKind.Absolute, out var uri)
        && string.Equals(uri.Scheme, Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase);

    public async Task<YipayRefundResult> RefundAsync(
        string orderNo,
        string? tradeNo,
        decimal amountCny,
        CancellationToken cancellationToken = default)
    {
        if (!IsConfigured)
        {
            return new YipayRefundResult(false, false, "易支付退款接口未配置");
        }
        if (string.IsNullOrWhiteSpace(orderNo))
        {
            return new YipayRefundResult(false, false, "订单号不能为空");
        }
        if (amountCny <= 0m)
        {
            return new YipayRefundResult(false, false, "退款金额无效");
        }

        // The gateway resolves refunds by out_trade_no. Sending trade_no as
        // well makes some deployments return "订单编号不存在", so only send
        // the merchant order number. tradeNo is still kept locally as the
        // provider tracking reference.
        var form = new Dictionary<string, string>(StringComparer.Ordinal)
        {
            ["pid"] = _pid,
            ["key"] = _key,
            ["out_trade_no"] = orderNo.Trim(),
            ["money"] = amountCny.ToString("0.00", CultureInfo.InvariantCulture)
        };

        try
        {
            using var client = _httpClientFactory.CreateClient("yipay-refund");
            using var request = new HttpRequestMessage(HttpMethod.Post, _refundUrl)
            {
                Content = new FormUrlEncodedContent(form)
            };
            using var response = await client.SendAsync(request, cancellationToken);
            var body = await response.Content.ReadAsStringAsync(cancellationToken);
            if (!response.IsSuccessStatusCode)
            {
                return new YipayRefundResult(
                    false,
                    true,
                    Truncate($"渠道返回 HTTP {(int)response.StatusCode}，请核实渠道退款状态"));
            }

            using var document = JsonDocument.Parse(body);
            var root = document.RootElement;
            if (root.ValueKind != JsonValueKind.Object)
            {
                return new YipayRefundResult(false, true, "渠道返回内容无法解析，请核实渠道退款状态");
            }
            var success = root.TryGetProperty("code", out var code) && IsSuccessCode(code);
            var message = root.TryGetProperty("msg", out var msg) && msg.ValueKind == JsonValueKind.String
                ? msg.GetString() ?? string.Empty
                : string.Empty;
            if (string.IsNullOrWhiteSpace(message))
            {
                message = success ? "退款成功" : "渠道退款失败";
            }

            // A non-1 code is a definitive provider rejection. An unparsable
            // response or transport failure is ambiguous and must be verified
            // in the provider console before retrying.
            return new YipayRefundResult(success, false, Truncate(message));
        }
        catch (JsonException)
        {
            return new YipayRefundResult(false, true, "渠道返回内容无法解析，请核实渠道退款状态");
        }
        catch (OperationCanceledException) when (!cancellationToken.IsCancellationRequested)
        {
            return new YipayRefundResult(false, true, "渠道退款请求超时，请核实渠道退款状态");
        }
        catch (HttpRequestException)
        {
            return new YipayRefundResult(false, true, "渠道退款请求失败，请核实渠道退款状态");
        }
    }

    private static bool IsSuccessCode(JsonElement code)
    {
        if (code.ValueKind == JsonValueKind.Number)
        {
            return code.TryGetInt32(out var number) && number == 1;
        }
        return code.ValueKind == JsonValueKind.String
            && string.Equals(code.GetString()?.Trim(), "1", StringComparison.Ordinal);
    }

    private static string Truncate(string message)
    {
        var normalized = (message ?? string.Empty).Replace('\r', ' ').Replace('\n', ' ').Trim();
        return normalized.Length <= MaxMessageLength ? normalized : normalized[..MaxMessageLength];
    }
}
