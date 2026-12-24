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
    public async Task AdminResourceList_ShouldSortByRequestedFieldAndDirection()
    {
        var login = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(login.Token);
        var categories = JsonDocument.Parse(await (await _client.GetAsync("/api/categories")).Content.ReadAsStringAsync()).RootElement;
        var categoryId = categories.EnumerateArray().First().GetProperty("id").GetInt32();
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var ids = new List<int>();

        async Task<int> Create(string label, decimal price, decimal memberPrice, string titlePrefix)
        {
            var response = await adminClient.PostAsJsonAsync("/api/admin/resources", new
            {
                title = $"{titlePrefix}-{suffix}",
                slug = $"sort-{label}-{suffix}",
                summary = "排序测试",
                description = "排序测试",
                coverImage = "https://example.com/sort.png",
                categoryId,
                price,
                memberPrice,
                isFeatured = false,
                vipIncluded = false,
                demoUrl = "",
                panUrl = "",
                extractionCode = "",
                tags = "排序测试"
            });
            response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
            var id = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement.GetProperty("id").GetInt32();
            ids.Add(id);
            return id;
        }

        var idA = await Create("a", 30m, 25m, "排序测试A");
        var idB = await Create("b", 10m, 5m, "排序测试B");
        var idC = await Create("c", 20m, 15m, "排序测试C");

        try
        {
            async Task<int[]> Query(string sortBy, string direction)
            {
                var payload = JsonDocument.Parse(await (await adminClient.GetAsync(
                    $"/api/admin/resources?page=1&pageSize=100&search={suffix}&sortBy={sortBy}&sortDirection={direction}"))
                    .Content.ReadAsStringAsync()).RootElement;
                return payload.GetProperty("items").EnumerateArray()
                    .Select(item => item.GetProperty("id").GetInt32())
                    .ToArray();
            }

            (await Query("price", "asc")).Should().Equal(idB, idC, idA);
            (await Query("memberPrice", "desc")).Should().Equal(idA, idC, idB);
            (await Query("title", "asc")).Should().Equal(idA, idB, idC);

            using (var scope = _factory.Services.CreateScope())
            {
                var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
                var resources = await db.Resources.Where(x => ids.Contains(x.Id)).ToDictionaryAsync(x => x.Id);
                resources[idA].Sales = 5;
                resources[idB].Sales = 50;
                resources[idC].Sales = 1;
                resources[idA].InventoryCapacity = 100;
                resources[idB].InventoryCapacity = 20;
                resources[idC].InventoryCapacity = 50;
                await db.SaveChangesAsync();
            }

            (await Query("sales", "desc")).Should().Equal(idB, idA, idC);
            (await Query("inventory", "desc")).Should().Equal(idA, idC, idB);
            (await Query("notARealSort", "asc")).Should().HaveCount(3);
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
