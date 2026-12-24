using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Platform;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task MembershipRenewal_ShouldExtendSamePlan_AndQueueDowngrade()
    {
        var buyer = await RegisterAndLoginAsync();
        using var client = CreateAuthorizedClient(buyer.Token);

        var plans = JsonDocument.Parse(await (await _client.GetAsync("/api/membership/plans")).Content.ReadAsStringAsync()).RootElement;
        var trial = plans.EnumerateArray().First(x => x.GetProperty("slug").GetString() == "trial-vip");
        var month = plans.EnumerateArray().First(x => x.GetProperty("slug").GetString() == "month-vip");
        var trialId = trial.GetProperty("id").GetInt32();
        var monthId = month.GetProperty("id").GetInt32();

        async Task PayMembership(int planId)
        {
            var order = await client.PostAsJsonAsync("/api/orders/membership", new { planId });
            order.StatusCode.Should().Be(HttpStatusCode.OK, await order.Content.ReadAsStringAsync());
            var orderNo = JsonDocument.Parse(await order.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString();
            var pay = await client.PostAsync($"/api/orders/{orderNo}/pay", null);
            pay.StatusCode.Should().Be(HttpStatusCode.OK, await pay.Content.ReadAsStringAsync());
        }

        async Task<DateTime> Expiry()
        {
            var dashboard = JsonDocument.Parse(await (await client.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement;
            return dashboard.GetProperty("vip").GetProperty("expiresAt").GetDateTime();
        }

        await PayMembership(trialId);
        var firstExpiry = await Expiry();
        firstExpiry.Should().BeAfter(DateTime.UtcNow.AddDays(6));

        await PayMembership(trialId);
        var renewedExpiry = await Expiry();
        renewedExpiry.Should().BeAfter(firstExpiry.AddDays(6));

        await PayMembership(monthId);
        var dashboard = JsonDocument.Parse(await (await client.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement;
        dashboard.GetProperty("vip").GetProperty("name").GetString().Should().Be("包月VIP");

        await PayMembership(trialId);
        var afterDowngrade = JsonDocument.Parse(await (await client.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement;
        afterDowngrade.GetProperty("vip").GetProperty("name").GetString().Should().Be("包月VIP");

        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var queued = await db.MembershipSubscriptions
            .Where(x => x.UserId == buyer.User.Id && x.MembershipPlanId == trialId && x.IsActive && x.StartsAt > DateTime.UtcNow)
            .OrderByDescending(x => x.Id)
            .FirstOrDefaultAsync();
        queued.Should().NotBeNull();
        queued!.ExpiresAt.Should().BeAfter(queued.StartsAt.AddDays(6));
    }

    [Fact]
    public async Task MembershipExpiryReminder_ShouldSendOnlyOnce()
    {
        var buyer = await RegisterAndLoginAsync();
        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var planId = await db.MembershipPlans.Select(x => x.Id).FirstAsync();
        var now = DateTime.UtcNow;

        db.MembershipSubscriptions.Add(new MembershipSubscription
        {
            UserId = buyer.User.Id,
            MembershipPlanId = planId,
            StartsAt = now.AddDays(-5),
            ExpiresAt = now.AddDays(2),
            IsActive = true
        });
        await db.SaveChangesAsync();

        (await MembershipExpiryReminderService.ProcessAsync(db, now)).Should().Be(1);
        (await db.Notices.CountAsync(x => x.UserId == buyer.User.Id && x.Title == "会员即将到期")).Should().Be(1);
        (await MembershipExpiryReminderService.ProcessAsync(db, now.AddHours(1))).Should().Be(0);
    }
}
