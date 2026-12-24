using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task Article_ShouldExposeBoundResourcesOnPublicDetail()
    {
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);
        var page = await _client.GetFromJsonAsync<ResourcePageDto>("/api/resources?page=1&pageSize=1", JsonOptions);
        var resource = page!.Items.First();
        var slug = $"article-bind-{Guid.NewGuid():N}"[..24];

        var create = await adminClient.PostAsJsonAsync("/api/admin/articles", new
        {
            title = "内容绑定资源测试",
            slug,
            excerpt = "文章到商品的转化路径",
            content = "正文内容",
            coverImage = "",
            type = "Guide",
            isPinned = false,
            resourceIds = resource.Id.ToString()
        });
        create.StatusCode.Should().Be(HttpStatusCode.OK, await create.Content.ReadAsStringAsync());

        var detail = JsonDocument.Parse(await (await _client.GetAsync($"/api/articles/{slug}")).Content.ReadAsStringAsync()).RootElement;
        detail.GetProperty("title").GetString().Should().Be("内容绑定资源测试");
        detail.GetProperty("resourceIds").EnumerateArray().Select(x => x.GetInt32()).Should().Contain(resource.Id);
        detail.GetProperty("resources").EnumerateArray().Should().Contain(x => x.GetProperty("id").GetInt32() == resource.Id);
    }
}
