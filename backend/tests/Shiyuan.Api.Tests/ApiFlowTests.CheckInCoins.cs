using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    private async Task SetWalletAsync(int userId, decimal stars, decimal checkInCoins)
    {
        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var user = await db.Users.SingleAsync(x => x.Id == userId);
        user.WalletBalance = stars;
        user.CheckInCoinBalance = checkInCoins;
        await db.SaveChangesAsync();
    }

    [Fact]
    public async Task CheckIn_ShouldCreditCheckInCoinsSeparatelyFromStars()
    {
        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);

        var before = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement;
        var walletBefore = before.GetProperty("user").GetProperty("walletBalance").GetDecimal();
        var coinBefore = before.GetProperty("user").GetProperty("checkInCoinBalance").GetDecimal();

        var checkIn = await buyerClient.PostAsync("/api/account/check-in", null);
        checkIn.StatusCode.Should().Be(HttpStatusCode.OK, await checkIn.Content.ReadAsStringAsync());
        var payload = JsonDocument.Parse(await checkIn.Content.ReadAsStringAsync()).RootElement;
        payload.GetProperty("walletBalance").GetDecimal().Should().Be(walletBefore);
        payload.GetProperty("checkInCoinBalance").GetDecimal().Should().BeGreaterThanOrEqualTo(coinBefore + 1);

        var after = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement;
        after.GetProperty("user").GetProperty("walletBalance").GetDecimal().Should().Be(walletBefore);
        after.GetProperty("user").GetProperty("checkInCoinBalance").GetDecimal()
            .Should().Be(payload.GetProperty("checkInCoinBalance").GetDecimal());
    }

    [Fact]
    public async Task WalletPayment_WithCheckInCoins_ShouldRefundEachCurrencyToItsOriginalSource()
    {
        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);
        const decimal initialStars = 10000m;
        const decimal initialCoins = 40m;
        await SetWalletAsync(buyer.User.Id, initialStars, initialCoins);

        var resources = await GetAllResourcesAsync();
        var resource = resources.Where(x => x.Price > 0 && !x.Consignment).OrderBy(x => x.Price).First();
        var create = await buyerClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = resource.Id });
        create.StatusCode.Should().Be(HttpStatusCode.OK, await create.Content.ReadAsStringAsync());
        var created = JsonDocument.Parse(await create.Content.ReadAsStringAsync()).RootElement;
        var orderNo = created.GetProperty("orderNo").GetString()!;
        var payable = created.GetProperty("payableAmount").GetDecimal();
        var coinUsed = Math.Min(15m, payable);
        var starPaid = payable - coinUsed;

        var pay = await buyerClient.PostAsync($"/api/orders/{orderNo}/pay?checkInCoinAmount={coinUsed.ToString(System.Globalization.CultureInfo.InvariantCulture)}", null);
        pay.StatusCode.Should().Be(HttpStatusCode.OK, await pay.Content.ReadAsStringAsync());

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var user = await db.Users.AsNoTracking().SingleAsync(x => x.Id == buyer.User.Id);
            user.WalletBalance.Should().Be(initialStars - starPaid);
            user.CheckInCoinBalance.Should().Be(initialCoins - coinUsed);
            var order = await db.Orders.AsNoTracking().SingleAsync(x => x.OrderNo == orderNo);
            order.CheckInCoinUsed.Should().Be(coinUsed);
            var payment = await db.WalletTransactions.AsNoTracking()
                .SingleAsync(x => x.ReferenceNo == orderNo && x.Type == WalletTransactionType.Payment);
            payment.Amount.Should().Be(-starPaid);
            payment.CheckInCoinAmount.Should().Be(-coinUsed);
        }

        var createRefund = await buyerClient.PostAsJsonAsync("/api/account/refunds", new
        {
            orderNo,
            reason = "签到币原路退回测试",
            detail = "星币和签到币应分别退回。"
        });
        createRefund.StatusCode.Should().Be(HttpStatusCode.OK, await createRefund.Content.ReadAsStringAsync());
        var refundPayload = JsonDocument.Parse(await createRefund.Content.ReadAsStringAsync()).RootElement;
        var refundId = refundPayload.GetProperty("id").GetInt32();
        refundPayload.GetProperty("amount").GetDecimal().Should().Be(starPaid);
        refundPayload.GetProperty("checkInCoinAmount").GetDecimal().Should().Be(coinUsed);

        var admin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(admin.Token);
        var approve = await adminClient.PutAsJsonAsync($"/api/admin/refunds/{refundId}", new
        {
            status = "Approved",
            adminNote = "验证签到币和星币原路退回"
        });
        approve.StatusCode.Should().Be(HttpStatusCode.OK, await approve.Content.ReadAsStringAsync());

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var user = await db.Users.AsNoTracking().SingleAsync(x => x.Id == buyer.User.Id);
            user.WalletBalance.Should().Be(initialStars);
            user.CheckInCoinBalance.Should().Be(initialCoins);
            var order = await db.Orders.AsNoTracking().SingleAsync(x => x.OrderNo == orderNo);
            order.Status.Should().Be(OrderStatus.Refunded);
            var refund = await db.WalletTransactions.AsNoTracking()
                .SingleAsync(x => x.Type == WalletTransactionType.Refund && x.ReferenceId == refundId.ToString());
            refund.Amount.Should().Be(starPaid);
            refund.CheckInCoinAmount.Should().Be(coinUsed);
        }
    }

    [Fact]
    public async Task ConcurrentWalletPayments_CannotOverdrawTheSameCheckInCoins()
    {
        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);
        await SetWalletAsync(buyer.User.Id, 10000m, 10m);

        var resources = await GetAllResourcesAsync();
        var candidates = resources.Where(x => x.Price >= 10 && !x.Consignment).OrderBy(x => x.Price).Take(2).ToList();
        candidates.Should().HaveCount(2);
        var orderNumbers = new List<string>();
        foreach (var resource in candidates)
        {
            var create = await buyerClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = resource.Id });
            create.StatusCode.Should().Be(HttpStatusCode.OK, await create.Content.ReadAsStringAsync());
            orderNumbers.Add(JsonDocument.Parse(await create.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString()!);
        }

        var responses = await Task.WhenAll(orderNumbers.Select(orderNo =>
            buyerClient.PostAsync($"/api/orders/{orderNo}/pay?checkInCoinAmount=10", null)));
        responses.Count(response => response.StatusCode == HttpStatusCode.OK).Should().Be(1);
        responses.Count(response => response.StatusCode == HttpStatusCode.BadRequest).Should().Be(1);

        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var user = await db.Users.AsNoTracking().SingleAsync(x => x.Id == buyer.User.Id);
        user.CheckInCoinBalance.Should().Be(0m);
        var paidCount = await db.Orders.CountAsync(x => orderNumbers.Contains(x.OrderNo) && x.Status == OrderStatus.Paid);
        paidCount.Should().Be(1);
        var paidOrder = await db.Orders.AsNoTracking().SingleAsync(x => orderNumbers.Contains(x.OrderNo) && x.Status == OrderStatus.Paid);
        user.WalletBalance.Should().Be(10000m - (paidOrder.PayableAmount - paidOrder.CheckInCoinUsed));
    }

    [Fact]
    public async Task RechargeRefund_ShouldRequireEnoughStarBalance_AndLeaveCheckInCoinsUntouched()
    {
        var buyer = await RegisterAndLoginAsync();
        await SetWalletAsync(buyer.User.Id, 30m, 100m);
        var admin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(admin.Token);

        var rejected = await adminClient.PostAsJsonAsync($"/api/admin/users/{buyer.User.Id}/recharge-refund", new
        {
            amount = 50m,
            reason = "超过星币余额的充值退款",
            requestId = Guid.NewGuid().ToString("N")
        });
        rejected.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await rejected.Content.ReadAsStringAsync()).Should().Contain("星币不足");

        var accepted = await adminClient.PostAsJsonAsync($"/api/admin/users/{buyer.User.Id}/recharge-refund", new
        {
            amount = 20m,
            reason = "充值退款测试",
            requestId = Guid.NewGuid().ToString("N")
        });
        accepted.StatusCode.Should().Be(HttpStatusCode.OK, await accepted.Content.ReadAsStringAsync());

        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var user = await db.Users.AsNoTracking().SingleAsync(x => x.Id == buyer.User.Id);
        user.WalletBalance.Should().Be(10m);
        user.CheckInCoinBalance.Should().Be(100m);
        var refund = await db.WalletTransactions.AsNoTracking()
            .SingleAsync(x => x.UserId == buyer.User.Id && x.Type == WalletTransactionType.RechargeRefund);
        refund.Amount.Should().Be(-20m);
        refund.CheckInCoinAmount.Should().Be(0m);
    }
}

public partial class ApiFlowTests
{
    [Fact]
    public async Task WalletPayment_ShouldRejectCheckInCoinsBeyondBalanceOrOrderAmount()
    {
        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);
        await SetWalletAsync(buyer.User.Id, 1000m, 5m);

        var resources = await GetAllResourcesAsync();
        var resource = resources.Where(x => x.Price >= 10 && !x.Consignment).OrderBy(x => x.Price).First();
        var create = await buyerClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = resource.Id });
        var created = JsonDocument.Parse(await create.Content.ReadAsStringAsync()).RootElement;
        var orderNo = created.GetProperty("orderNo").GetString()!;
        var payable = created.GetProperty("payableAmount").GetDecimal();

        var overBalance = await buyerClient.PostAsync($"/api/orders/{orderNo}/pay?checkInCoinAmount=6", null);
        overBalance.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await overBalance.Content.ReadAsStringAsync()).Should().Contain("签到币不足");

        var overOrder = await buyerClient.PostAsync($"/api/orders/{orderNo}/pay?checkInCoinAmount={payable + 1m}", null);
        overOrder.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var user = await db.Users.AsNoTracking().SingleAsync(x => x.Id == buyer.User.Id);
        user.WalletBalance.Should().Be(1000m);
        user.CheckInCoinBalance.Should().Be(5m);
        (await db.Orders.AsNoTracking().SingleAsync(x => x.OrderNo == orderNo)).Status.Should().Be(OrderStatus.Pending);
    }
}
