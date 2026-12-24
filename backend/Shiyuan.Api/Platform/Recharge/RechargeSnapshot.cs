namespace Shiyuan.Api.Platform.Recharge;

public sealed record RechargeSnapshot(
    int PackageId,
    string Name,
    decimal PayAmountCny,
    decimal BonusStars,
    int[] BonusResourceIds,
    int? BonusMembershipPlanId,
    int BonusMembershipDays)
{
    public decimal BaseStars => PayAmountCny;
    public decimal TotalStars => PayAmountCny + BonusStars;
}
