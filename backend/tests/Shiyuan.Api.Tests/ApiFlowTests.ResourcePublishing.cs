using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using FluentAssertions;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task Admin_ShouldScheduleResource_AndOnlyExposeItAfterPublishedAt()
    {
        var login = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(login.Token);

        var categories = JsonDocument.Parse(await (await _client.GetAsync("/api/categories")).Content.ReadAsStringAsync()).RootElement;
        var categoryId = categories.EnumerateArray().First().GetProperty("id").GetInt32();
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var slug = $"scheduled-{suffix}";
        var future = DateTime.UtcNow.AddDays(1);

        async Task<HttpResponseMessage> Upsert(HttpMethod method, string url, DateTime publishedAt)
            => await adminClient.SendAsync(new HttpRequestMessage(method, url)
            {
                Content = JsonContent.Create(new
                {
                    title = $"定时上架资源 {suffix}",
                    slug,
                    summary = "定时上架测试",
                    description = "验证发布时间控制公开可见性",
                    coverImage = "https://example.com/scheduled.png",
                    categoryId,
                    price = 12m,
                    memberPrice = 10m,
                    isFeatured = true,
                    vipIncluded = false,
                    demoUrl = "",
                    panUrl = "",
                    extractionCode = "",
                    tags = "定时上架",
                    publishedAt
                })
            });

        var create = await Upsert(HttpMethod.Post, "/api/admin/resources", future);
        create.StatusCode.Should().Be(HttpStatusCode.OK, await create.Content.ReadAsStringAsync());
        var resourceId = JsonDocument.Parse(await create.Content.ReadAsStringAsync()).RootElement.GetProperty("id").GetInt32();

        try
        {
            var adminList = JsonDocument.Parse(await (await adminClient.GetAsync($"/api/admin/resources?page=1&pageSize=100&search={suffix}")).Content.ReadAsStringAsync()).RootElement;
            var adminResource = adminList.GetProperty("items").EnumerateArray().First(x => x.GetProperty("id").GetInt32() == resourceId);
            var storedPublishedAt = adminResource.GetProperty("publishedAt").GetDateTime();
            storedPublishedAt.Should().BeCloseTo(future, TimeSpan.FromSeconds(5));

            (await _client.GetAsync($"/api/resources/{slug}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
            var publicList = await GetAllResourceJsonAsync();
            publicList.Should().NotContain(x => x.GetProperty("slug").GetString() == slug);
            var bySlugs = JsonDocument.Parse(await (await _client.GetAsync($"/api/resources/by-slugs?slugs={slug}")).Content.ReadAsStringAsync()).RootElement;
            bySlugs.GetArrayLength().Should().Be(0);
            var home = JsonDocument.Parse(await (await _client.GetAsync("/api/home")).Content.ReadAsStringAsync()).RootElement;
            home.GetProperty("featuredResources").EnumerateArray().Should().NotContain(x => x.GetProperty("slug").GetString() == slug);
            (await (await _client.GetAsync("/api/sitemap.xml")).Content.ReadAsStringAsync()).Should().NotContain(slug);

            var buyer = await RegisterAndLoginAsync();
            using var buyerClient = CreateAuthorizedClient(buyer.Token);
            var blockedOrder = await buyerClient.PostAsJsonAsync("/api/orders/resource", new { resourceId });
            blockedOrder.StatusCode.Should().Be(HttpStatusCode.BadRequest);
            (await blockedOrder.Content.ReadAsStringAsync()).Should().Contain("尚未上架");

            var publishNow = await Upsert(HttpMethod.Put, $"/api/admin/resources/{resourceId}", DateTime.UtcNow.AddMinutes(-1));
            publishNow.StatusCode.Should().Be(HttpStatusCode.OK, await publishNow.Content.ReadAsStringAsync());

            (await _client.GetAsync($"/api/resources/{slug}")).StatusCode.Should().Be(HttpStatusCode.OK);
            var order = await buyerClient.PostAsJsonAsync("/api/orders/resource", new { resourceId });
            order.StatusCode.Should().Be(HttpStatusCode.OK, await order.Content.ReadAsStringAsync());
        }
        finally
        {
            await adminClient.DeleteAsync($"/api/admin/resources/{resourceId}");
        }
    }

    [Fact]
    public async Task Admin_ShouldImportAndExportPublishedAt_InCsv()
    {
        var login = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(login.Token);

        var categories = JsonDocument.Parse(await (await _client.GetAsync("/api/categories")).Content.ReadAsStringAsync()).RootElement;
        var categoryId = categories.EnumerateArray().First().GetProperty("id").GetInt32();
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var future = DateTime.UtcNow.AddDays(2);
        var futureSlug = $"csv-future-{suffix}";
        var immediateSlug = $"csv-immediate-{suffix}";

        var csv = "title,slug,summary,description,coverImage,categoryId,price,memberPrice,vipIncluded,isFeatured,isActive,tags,publishedAt\n" +
            $"CSV 定时资源,{futureSlug},定时,定时,,{categoryId},20,18,false,false,true,定时,{future:yyyy-MM-dd HH:mm:ss}\n" +
            $"CSV 老格式资源,{immediateSlug},兼容,兼容,,{categoryId},21,19,false,false,true,兼容\n";
        using var form = new MultipartFormDataContent();
        var fileContent = new ByteArrayContent(Encoding.UTF8.GetBytes(csv));
        fileContent.Headers.ContentType = new MediaTypeHeaderValue("text/csv");
        form.Add(fileContent, "file", "resources.csv");
        var import = await adminClient.PostAsync("/api/admin/resources/import", form);
        import.StatusCode.Should().Be(HttpStatusCode.OK, await import.Content.ReadAsStringAsync());
        var importResult = JsonDocument.Parse(await import.Content.ReadAsStringAsync()).RootElement;
        importResult.GetProperty("imported").GetInt32().Should().Be(2);
        importResult.GetProperty("failed").GetInt32().Should().Be(0);

        try
        {
            (await _client.GetAsync($"/api/resources/{futureSlug}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
            (await _client.GetAsync($"/api/resources/{immediateSlug}")).StatusCode.Should().Be(HttpStatusCode.OK);

            var adminList = JsonDocument.Parse(await (await adminClient.GetAsync($"/api/admin/resources?page=1&pageSize=100&search={suffix}")).Content.ReadAsStringAsync()).RootElement;
            var imported = adminList.GetProperty("items").EnumerateArray().First(x => x.GetProperty("slug").GetString() == futureSlug);
            imported.GetProperty("publishedAt").GetDateTime().Should().BeCloseTo(future, TimeSpan.FromSeconds(5));
            var immediate = adminList.GetProperty("items").EnumerateArray().First(x => x.GetProperty("slug").GetString() == immediateSlug);
            immediate.GetProperty("publishedAt").GetDateTime().Should().BeBefore(DateTime.UtcNow.AddMinutes(1));

            var export = await adminClient.GetAsync("/api/admin/resources/export");
            export.StatusCode.Should().Be(HttpStatusCode.OK);
            var exportedCsv = await export.Content.ReadAsStringAsync();
            exportedCsv.Should().Contain("publishedAt");
            exportedCsv.Should().Contain(future.ToString("yyyy-MM-dd'T'HH:mm:ss'Z'"));
        }
        finally
        {
            foreach (var resourceSlug in new[] { futureSlug, immediateSlug })
            {
                var list = JsonDocument.Parse(await (await adminClient.GetAsync($"/api/admin/resources?page=1&pageSize=10&search={resourceSlug}")).Content.ReadAsStringAsync()).RootElement;
                var resource = list.GetProperty("items").EnumerateArray().FirstOrDefault(x => x.GetProperty("slug").GetString() == resourceSlug);
                if (resource.ValueKind != JsonValueKind.Undefined)
                {
                    await adminClient.DeleteAsync($"/api/admin/resources/{resource.GetProperty("id").GetInt32()}");
                }
            }
        }
    }
}

public partial class ApiFlowTests
{
    [Fact]
    public async Task PublicResourceList_ShouldSortLatestByPublishedAt_AndExposeCardDates()
    {
        var login = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(login.Token);
        var categories = JsonDocument.Parse(await (await _client.GetAsync("/api/categories")).Content.ReadAsStringAsync()).RootElement;
        var categoryId = categories.EnumerateArray().First().GetProperty("id").GetInt32();
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var ids = new List<int>();

        async Task<int> Create(string label, DateTime publishedAt)
        {
            var response = await adminClient.PostAsJsonAsync("/api/admin/resources", new
            {
                title = $"上架排序-{label}-{suffix}",
                slug = $"published-sort-{label}-{suffix}",
                summary = "上架排序测试",
                description = "上架排序测试",
                coverImage = "https://example.com/published-sort.png",
                categoryId,
                price = 10m,
                memberPrice = 8m,
                isFeatured = false,
                vipIncluded = false,
                demoUrl = "",
                panUrl = "",
                extractionCode = "",
                tags = "上架排序",
                publishedAt
            });
            response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
            var id = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement.GetProperty("id").GetInt32();
            ids.Add(id);
            return id;
        }

        var oldId = await Create("old", DateTime.UtcNow.AddDays(-2));
        var newId = await Create("new", DateTime.UtcNow.AddDays(-1));
        try
        {
            var payload = JsonDocument.Parse(await (await _client.GetAsync(
                $"/api/resources?search={suffix}&sort=latest&page=1&pageSize=100")).Content.ReadAsStringAsync()).RootElement;
            var items = payload.GetProperty("items").EnumerateArray().ToList();
            items.Select(item => item.GetProperty("id").GetInt32()).Should().Equal(newId, oldId);
            items[0].GetProperty("publishedAt").GetDateTime().Should().BeAfter(items[1].GetProperty("publishedAt").GetDateTime());
            items[0].GetProperty("updatedAt").ValueKind.Should().Be(JsonValueKind.String);
        }
        finally
        {
            foreach (var id in ids)
            {
                await adminClient.DeleteAsync($"/api/admin/resources/{id}");
            }
        }
    }
}
