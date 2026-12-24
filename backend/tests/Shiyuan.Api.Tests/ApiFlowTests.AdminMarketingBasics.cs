using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.Extensions.DependencyInjection;
using Shiyuan.Api.Data;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task Admin_ShouldCreateUpdateDeleteBanner_Successfully()
    {
        var login = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var authClient = CreateAuthorizedClient(login.Token);

        var create = await authClient.PostAsJsonAsync("/api/admin/banners", new
        {
            title = "首页新活动",
            subtitle = "用于验证轮播管理接口",
            imageUrl = "/covers/bundle.jpg",
            linkUrl = "/vip",
            linkText = "立即查看",
            badge = "活动",
            sortOrder = 9,
            isActive = true
        });

        create.StatusCode.Should().Be(HttpStatusCode.OK);
        var bannerId = JsonDocument.Parse(await create.Content.ReadAsStringAsync()).RootElement.GetProperty("id").GetInt32();

        var update = await authClient.PutAsJsonAsync($"/api/admin/banners/{bannerId}", new
        {
            title = "首页新活动-更新",
            subtitle = "更新后的轮播内容",
            imageUrl = "/covers/guide.jpg",
            linkUrl = "/resources",
            linkText = "去选购",
            badge = "更新",
            sortOrder = 1,
            isActive = false
        });

        update.StatusCode.Should().Be(HttpStatusCode.OK);

        var banners = await authClient.GetFromJsonAsync<List<BannerDto>>("/api/admin/banners", JsonOptions);
        banners.Should().NotBeNull();
        var updated = banners!.Single(x => x.Id == bannerId);
        updated.Title.Should().Be("首页新活动-更新");
        updated.IsActive.Should().BeFalse();
        updated.SortOrder.Should().Be(1);

        var delete = await authClient.DeleteAsync($"/api/admin/banners/{bannerId}");
        delete.StatusCode.Should().Be(HttpStatusCode.OK);

        var afterDelete = await authClient.GetFromJsonAsync<List<BannerDto>>("/api/admin/banners", JsonOptions);
        afterDelete!.Any(x => x.Id == bannerId).Should().BeFalse();
    }
}
