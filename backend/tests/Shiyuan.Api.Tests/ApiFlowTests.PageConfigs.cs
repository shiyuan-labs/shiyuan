using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task Admin_ShouldValidateCuratedPageConfigs_AndPublicEndpointShouldReturnDefaults()
    {
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);

        var before = JsonDocument.Parse(await (await _client.GetAsync("/api/page-configs/resources")).Content.ReadAsStringAsync()).RootElement;
        before.GetProperty("configs").GetProperty("heroTitle").GetString().Should().Be("资源商城");
        before.GetProperty("configs").TryGetProperty("loadingText", out _).Should().BeFalse();
        before.GetProperty("configs").TryGetProperty("errorText", out _).Should().BeFalse();

        var unknownPage = await _client.GetAsync("/api/page-configs/home");
        unknownPage.StatusCode.Should().Be(HttpStatusCode.NotFound);

        var unknownReset = await adminClient.PostAsync("/api/admin/page-configs/home/reset", null);
        unknownReset.StatusCode.Should().Be(HttpStatusCode.NotFound);

        var unknownKey = await adminClient.PutAsJsonAsync("/api/admin/page-configs/resources", new { notAKey = "x" });
        unknownKey.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var emptyRequired = await adminClient.PutAsJsonAsync("/api/admin/page-configs/resources", new { heroTitle = "" });
        emptyRequired.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var missingPlaceholder = await adminClient.PutAsJsonAsync("/api/admin/page-configs/resource-detail", new { memberPriceFormat = "会员价" });
        missingPlaceholder.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var update = await adminClient.PutAsJsonAsync("/api/admin/page-configs/resources", new
        {
            heroTitle = "精选资源库",
            emptyText = "暂时没有资源"
        });
        update.StatusCode.Should().Be(HttpStatusCode.OK);

        var after = JsonDocument.Parse(await (await _client.GetAsync("/api/page-configs/resources")).Content.ReadAsStringAsync()).RootElement;
        after.GetProperty("configs").GetProperty("heroTitle").GetString().Should().Be("精选资源库");
        after.GetProperty("configs").GetProperty("emptyText").GetString().Should().Be("暂时没有资源");

        var validPlaceholder = await adminClient.PutAsJsonAsync("/api/admin/page-configs/resource-detail", new { memberPriceFormat = "会员专享 {price}" });
        validPlaceholder.StatusCode.Should().Be(HttpStatusCode.OK);
        var detail = JsonDocument.Parse(await (await _client.GetAsync("/api/page-configs/resource-detail")).Content.ReadAsStringAsync()).RootElement;
        detail.GetProperty("configs").GetProperty("memberPriceFormat").GetString().Should().Be("会员专享 {price}");

        var delivery = JsonDocument.Parse(await (await _client.GetAsync("/api/page-configs/delivery")).Content.ReadAsStringAsync()).RootElement;
        delivery.GetProperty("configs").GetProperty("noticeTitle").GetString().Should().Be("交付凭证使用提醒");
        delivery.GetProperty("configs").GetProperty("noticeContent").GetString().Should().Contain("请先转存到自己的网盘");

        var reset = await adminClient.PostAsync("/api/admin/page-configs/resources/reset", null);
        reset.StatusCode.Should().Be(HttpStatusCode.OK);
        var resetDetail = await adminClient.PostAsync("/api/admin/page-configs/resource-detail/reset", null);
        resetDetail.StatusCode.Should().Be(HttpStatusCode.OK);

        var afterReset = JsonDocument.Parse(await (await _client.GetAsync("/api/page-configs/resources")).Content.ReadAsStringAsync()).RootElement;
        afterReset.GetProperty("configs").GetProperty("heroTitle").GetString().Should().Be("资源商城");
        afterReset.GetProperty("configs").GetProperty("emptyText").GetString().Should().Be("暂无符合条件的资源");
    }
}
