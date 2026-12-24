namespace Shiyuan.Api.Domain;

/// <summary>
/// Star coins are the in-app wallet unit. The current reference rate is
/// 1 CNY = 1 star. Resource and membership prices are denominated in the same unit.
/// </summary>
public static class StarCurrency
{
    public const decimal StarsPerCny = 1m;

    public static decimal ToCny(decimal stars)
        => decimal.Round(stars / StarsPerCny, 2, MidpointRounding.AwayFromZero);
}
