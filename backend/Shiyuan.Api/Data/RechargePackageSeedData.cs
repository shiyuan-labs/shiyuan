using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Data;

public static class RechargePackageSeedData
{
    /// <summary>
    /// Seeds a minimal set of 1:1 recharge packages on the first deployment.
    /// Admins can edit, disable, delete or add bonus resources/membership later.
    /// </summary>
    public static void Initialize(AppDbContext db)
    {
        if (db.RechargePackages.Any()) return;

        var packages = new[]
        {
            NewPackage("10 元", 10m, 0, 10),
            NewPackage("50 元", 50m, 5m, 20),
            NewPackage("100 元", 100m, 12m, 30),
            NewPackage("300 元", 300m, 45m, 40),
            NewPackage("500 元", 500m, 100m, 50)
        };
        db.RechargePackages.AddRange(packages);
        db.SaveChanges();
    }

    private static RechargePackage NewPackage(string name, decimal payAmountCny, decimal bonusStars, int sortOrder)
        => new()
        {
            Name = name,
            Description = bonusStars > 0
                ? $"充值 {payAmountCny:0.##} 元，到账 {payAmountCny + bonusStars:0.##} 星币（含赠送 {bonusStars:0.##} 星币）"
                : $"充值 {payAmountCny:0.##} 元，到账 {payAmountCny:0.##} 星币",
            PayAmountCny = payAmountCny,
            BonusStars = bonusStars,
            SortOrder = sortOrder,
            IsActive = true
        };
}
