using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Data;

public static class YipayPaymentChannelSeedData
{
    /// <summary>
    /// Adds the public Yipay channels once merchant credentials are configured.
    /// The admin console can still edit names, ordering, availability and support flags.
    /// </summary>
    public static void Initialize(AppDbContext db, IConfiguration configuration)
    {
        var pid = configuration["Payments:Yipay:Pid"]?.Trim();
        var key = configuration["Payments:Yipay:Key"]?.Trim();
        if (string.IsNullOrWhiteSpace(pid) || string.IsNullOrWhiteSpace(key))
        {
            return;
        }

        var changed = false;
        var channels = db.PaymentChannels.ToList();

        var wechat = channels.FirstOrDefault(x => string.Equals(x.Code, "wechatpay", StringComparison.OrdinalIgnoreCase));
        if (wechat is not null && !string.Equals(wechat.Provider, "Yipay", StringComparison.OrdinalIgnoreCase))
        {
            wechat.Name = "微信支付";
            wechat.Provider = "Yipay";
            wechat.Description = "微信支付（易支付）";
            wechat.Badge = "推荐";
            wechat.SortOrder = 3;
            wechat.IsActive = true;
            wechat.SupportsResource = true;
            wechat.SupportsMembership = true;
            changed = true;
        }

        if (channels.All(x => !string.Equals(x.Code, "alipay", StringComparison.OrdinalIgnoreCase)))
        {
            db.PaymentChannels.Add(new PaymentChannel
            {
                Name = "支付宝",
                Code = "alipay",
                Provider = "Yipay",
                Description = "支付宝（易支付）",
                Badge = string.Empty,
                SortOrder = 2,
                IsActive = true,
                SupportsResource = true,
                SupportsMembership = true
            });
            changed = true;
        }

        if (changed)
        {
            db.SaveChanges();
        }
    }
}
