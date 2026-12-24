using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Shiyuan.Api.Data;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task Admin_ShouldAdjustWalletWithLedgerAndIdempotency()
    {
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);
        var user = await RegisterAndLoginAsync();
        var requestId = Guid.NewGuid().ToString("N");

        var directEdit = await adminClient.PutAsJsonAsync($"/api/admin/users/{user.User.Id}", new
        {
            name = user.User.Name,
            role = "User",
            avatarUrl = user.User.AvatarUrl,
            walletBalance = user.User.WalletBalance + 10
        });
        directEdit.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var adjust = await adminClient.PostAsJsonAsync($"/api/admin/users/{user.User.Id}/wallet-adjustment", new
        {
            amount = 100,
            reason = "活动补发",
            requestId
        });
        adjust.StatusCode.Should().Be(HttpStatusCode.OK);
        var adjusted = JsonDocument.Parse(await adjust.Content.ReadAsStringAsync()).RootElement;
        adjusted.GetProperty("balance").GetDecimal().Should().Be(user.User.WalletBalance + 100);
        adjusted.GetProperty("idempotent").GetBoolean().Should().BeFalse();

        var repeat = await adminClient.PostAsJsonAsync($"/api/admin/users/{user.User.Id}/wallet-adjustment", new
        {
            amount = 100,
            reason = "活动补发",
            requestId
        });
        repeat.StatusCode.Should().Be(HttpStatusCode.OK);
        var repeated = JsonDocument.Parse(await repeat.Content.ReadAsStringAsync()).RootElement;
        repeated.GetProperty("balance").GetDecimal().Should().Be(user.User.WalletBalance + 100);
        repeated.GetProperty("idempotent").GetBoolean().Should().BeTrue();

        var tooMuch = await adminClient.PostAsJsonAsync($"/api/admin/users/{user.User.Id}/wallet-adjustment", new
        {
            amount = -99999,
            reason = "异常扣减",
            requestId = Guid.NewGuid().ToString("N")
        });
        tooMuch.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var ledger = await db.WalletTransactions
            .Where(x => x.UserId == user.User.Id && x.ReferenceType == "AdminAdjustment")
            .ToListAsync();
        ledger.Should().ContainSingle();
        ledger[0].BalanceAfter.Should().Be(user.User.WalletBalance + 100);
        (await db.AuditLogs.CountAsync(x => x.Action == "UserWalletAdjusted" && x.TargetId == user.User.Id.ToString())).Should().Be(1);
    }

    [Fact]
    public async Task Admin_ShouldDisableAndReEnableUser()
    {
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);
        var user = await RegisterAndLoginAsync();
        using var userClient = CreateAuthorizedClient(user.Token);

        var disable = await adminClient.PutAsJsonAsync($"/api/admin/users/{user.User.Id}", new
        {
            name = user.User.Name,
            role = "User",
            avatarUrl = user.User.AvatarUrl,
            isDisabled = true
        });
        disable.StatusCode.Should().Be(HttpStatusCode.OK);

        (await userClient.GetAsync("/api/account/dashboard")).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
        (await _client.PostAsJsonAsync("/api/auth/login", new { email = user.User.Email, password = "Demo123!" }))
            .StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var enable = await adminClient.PutAsJsonAsync($"/api/admin/users/{user.User.Id}", new
        {
            name = user.User.Name,
            role = "User",
            avatarUrl = user.User.AvatarUrl,
            isDisabled = false
        });
        enable.StatusCode.Should().Be(HttpStatusCode.OK);

        var loginAgain = await _client.PostAsJsonAsync("/api/auth/login", new { email = user.User.Email, password = "Demo123!" });
        loginAgain.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Admin_ShouldSeeOrderDetails_AndCancelPendingOrder()
    {
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);
        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);

        var page = await _client.GetFromJsonAsync<ResourcePageDto>("/api/resources?page=1&pageSize=1", JsonOptions);
        var resource = page!.Items.First();

        var create = await buyerClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = resource.Id });
        create.StatusCode.Should().Be(HttpStatusCode.OK);
        var orderNo = JsonDocument.Parse(await create.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString();

        var orders = JsonDocument.Parse(await (await adminClient.GetAsync("/api/admin/orders?page=1&pageSize=100")).Content.ReadAsStringAsync()).RootElement;
        var order = orders.GetProperty("items").EnumerateArray().First(x => x.GetProperty("orderNo").GetString() == orderNo);
        order.GetProperty("userId").GetInt32().Should().Be(buyer.User.Id);
        order.GetProperty("userName").GetString().Should().Be(buyer.User.Name);
        order.GetProperty("items").EnumerateArray().Should().NotBeEmpty();

        var cancel = await adminClient.PostAsync($"/api/admin/orders/{orderNo}/cancel", null);
        cancel.StatusCode.Should().Be(HttpStatusCode.OK);

        var detail = JsonDocument.Parse(await (await buyerClient.GetAsync($"/api/orders/{orderNo}")).Content.ReadAsStringAsync()).RootElement;
        detail.GetProperty("status").GetString().Should().Be("Cancelled");

        var cancelAgain = await adminClient.PostAsync($"/api/admin/orders/{orderNo}/cancel", null);
        cancelAgain.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await db.AuditLogs.CountAsync(x => x.Action == "OrderCancelledByAdmin")).Should().BeGreaterThan(0);
    }

    [Fact]
    public async Task AdminUserList_ShouldExposeRegistrationAndLastLoginDetails()
    {
        var admin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(admin.Token);
        var target = await RegisterAndLoginAsync();
        var login = await _client.PostAsJsonAsync("/api/auth/login", new { email = target.User.Email, password = "Demo123!" });
        login.StatusCode.Should().Be(System.Net.HttpStatusCode.OK);

        var list = JsonDocument.Parse(await (await adminClient.GetAsync($"/api/admin/users?search={Uri.EscapeDataString(target.User.Email)}&page=1&pageSize=20")).Content.ReadAsStringAsync()).RootElement;
        var item = list.GetProperty("items").EnumerateArray().First(x => x.GetProperty("id").GetInt32() == target.User.Id);
        item.GetProperty("registrationCountry").GetString().Should().NotBeNull();
        item.GetProperty("registrationDevice").GetString().Should().NotBeNullOrWhiteSpace();
        item.GetProperty("createdAt").GetString().Should().NotBeNullOrWhiteSpace();
        item.GetProperty("lastLoginAt").ValueKind.Should().NotBe(JsonValueKind.Null);
        item.GetProperty("lastLoginDevice").GetString().Should().NotBeNullOrWhiteSpace();
        item.GetProperty("lastLoginCountry").GetString().Should().NotBeNull();
    }

}
