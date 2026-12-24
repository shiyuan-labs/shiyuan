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
    public async Task Admin_BatchPriceStatusExportAndImport_ShouldWork()
    {
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);
        var categories = JsonDocument.Parse(await (await _client.GetAsync("/api/categories")).Content.ReadAsStringAsync()).RootElement;
        var categoryId = categories.EnumerateArray().First().GetProperty("id").GetInt32();
        var suffix = Guid.NewGuid().ToString("N")[..8];

        async Task<int> Create(string title, string slug)
        {
            var response = await adminClient.PostAsJsonAsync("/api/admin/resources", new
            {
                title,
                slug,
                summary = "批量操作测试",
                description = "批量操作测试",
                coverImage = "https://example.com/batch.png",
                categoryId,
                price = 100m,
                memberPrice = 80m,
                isFeatured = false,
                vipIncluded = false,
                demoUrl = "",
                panUrl = "",
                extractionCode = "",
                tags = "批量"
            });
            response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
            return JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement.GetProperty("id").GetInt32();
        }

        var firstId = await Create($"批量资源 A {suffix}", $"batch-a-{suffix}");
        var secondId = await Create($"批量资源 B {suffix}", $"batch-b-{suffix}");

        var status = await adminClient.PostAsJsonAsync("/api/admin/resources/batch-status", new
        {
            ids = new[] { firstId, secondId },
            isActive = false
        });
        status.StatusCode.Should().Be(HttpStatusCode.OK);

        var price = await adminClient.PostAsJsonAsync("/api/admin/resources/batch-price", new
        {
            ids = new[] { firstId, secondId },
            mode = "increase_percent",
            value = 10m,
            includeMemberPrice = true
        });
        price.StatusCode.Should().Be(HttpStatusCode.OK);

        var paged = JsonDocument.Parse(await (await adminClient.GetAsync("/api/admin/resources?page=1&pageSize=10")).Content.ReadAsStringAsync()).RootElement;
        paged.GetProperty("pageSize").GetInt32().Should().Be(10);
        paged.GetProperty("items").EnumerateArray().Should().HaveCountLessThanOrEqualTo(10);
        paged.GetProperty("total").GetInt32().Should().BeGreaterThan(10);
        var searched = JsonDocument.Parse(await (await adminClient.GetAsync($"/api/admin/resources?page=1&pageSize=100&search={suffix}")).Content.ReadAsStringAsync()).RootElement;
        searched.GetProperty("total").GetInt32().Should().BeGreaterThanOrEqualTo(2);

        var list = JsonDocument.Parse(await (await adminClient.GetAsync("/api/admin/resources?page=1&pageSize=100")).Content.ReadAsStringAsync()).RootElement;
        var first = list.GetProperty("items").EnumerateArray().First(x => x.GetProperty("id").GetInt32() == firstId);
        first.GetProperty("price").GetDecimal().Should().Be(110m);
        first.GetProperty("memberPrice").GetDecimal().Should().Be(88m);
        first.GetProperty("isActive").GetBoolean().Should().BeFalse();

        var export = await adminClient.GetAsync("/api/admin/resources/export");
        export.StatusCode.Should().Be(HttpStatusCode.OK);
        export.Content.Headers.ContentType?.MediaType.Should().Be("text/csv");
        var csv = await export.Content.ReadAsStringAsync();
        csv.Should().Contain($"batch-a-{suffix}");
        csv.Should().Contain("title,slug");

        var formulaId = await Create($"=1+1 {suffix}", $"csv-formula-{suffix}");
        var formulaExport = await adminClient.GetAsync("/api/admin/resources/export");
        var formulaCsv = await formulaExport.Content.ReadAsStringAsync();
        formulaCsv.Should().Contain($"\"'=1+1 {suffix}");
        (await adminClient.DeleteAsync($"/api/admin/resources/{formulaId}")).StatusCode.Should().Be(HttpStatusCode.OK);

        var importSlug = $"batch-import-{suffix}";
        var importCsv = "title,slug,summary,description,coverImage,categoryId,price,memberPrice,vipIncluded,isFeatured,isActive,tags\n" +
            $"CSV 导入资源,{importSlug},导入摘要,导入描述,,{categoryId},66,55,false,false,true,导入\n" +
            $"重复 Slug,{importSlug},重复,重复,,{categoryId},66,55,false,false,true,\n";
        using var form = new MultipartFormDataContent();
        var fileContent = new ByteArrayContent(Encoding.UTF8.GetBytes(importCsv));
        fileContent.Headers.ContentType = new MediaTypeHeaderValue("text/csv");
        form.Add(fileContent, "file", "resources.csv");
        var import = await adminClient.PostAsync("/api/admin/resources/import", form);
        import.StatusCode.Should().Be(HttpStatusCode.OK, await import.Content.ReadAsStringAsync());
        var importResult = JsonDocument.Parse(await import.Content.ReadAsStringAsync()).RootElement;
        importResult.GetProperty("imported").GetInt32().Should().Be(1);
        importResult.GetProperty("failed").GetInt32().Should().Be(1);

        var imported = await (await adminClient.GetAsync("/api/admin/resources")).Content.ReadAsStringAsync();
        imported.Should().Contain(importSlug);
    }
}
