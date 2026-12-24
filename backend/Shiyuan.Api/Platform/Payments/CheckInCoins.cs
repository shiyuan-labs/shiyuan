namespace Shiyuan.Api.Platform.Payments;

/// <summary>
/// Check-in coins are a separate currency with the same purchasing power as
/// stars. They are only earned by check-in and can optionally offset a wallet
/// payment. This helper centralizes the validation rules.
/// </summary>
public static class CheckInCoins
{
    public static bool TryResolveAmount(
        decimal requested,
        decimal balance,
        decimal payable,
        out decimal applied,
        out string? error)
    {
        applied = 0m;
        error = null;
        if (requested < 0m)
        {
            error = "签到币抵扣金额不能为负数";
            return false;
        }
        if (requested > balance)
        {
            error = "签到币不足";
            return false;
        }
        if (requested > payable)
        {
            error = "签到币抵扣金额不能超过订单应付金额";
            return false;
        }
        applied = requested;
        return true;
    }
}
