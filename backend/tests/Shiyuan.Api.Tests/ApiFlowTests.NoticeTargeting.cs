using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task VipNotice_ShouldNotBeVisibleToNonVipUsers()
    {
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);
        var title = $"VIP 公告 {Guid.NewGuid():N}";

        var create = await adminClient.PostAsJsonAsync("/api/admin/notices", new
        {
            title,
            summary = "仅会员可见",
            content = "这是一条会员公告。",
            linkUrl = "",
            badge = "VIP",
            level = "Info",
            targetScope = "VIP",
            sortOrder = 1,
            isPinned = false,
            isPopup = false,
            isActive = true
        });
        create.StatusCode.Should().Be(HttpStatusCode.OK, await create.Content.ReadAsStringAsync());
        var created = JsonDocument.Parse(await create.Content.ReadAsStringAsync()).RootElement;
        created.GetProperty("targetScope").GetString().Should().Be("Vip");
        var noticeId = created.GetProperty("id").GetInt32();

        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);
        var notices = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/notices")).Content.ReadAsStringAsync()).RootElement;
        notices.GetProperty("items").EnumerateArray().Any(x => x.GetProperty("id").GetInt32() == noticeId).Should().BeFalse();

        (await adminClient.DeleteAsync($"/api/admin/notices/{noticeId}")).StatusCode.Should().Be(HttpStatusCode.OK);
    }
}
