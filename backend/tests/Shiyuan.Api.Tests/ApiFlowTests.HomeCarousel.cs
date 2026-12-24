using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task HomeCarousel_ShouldCombineBannersAndBundles_AndPersistGlobalOrder()
    {
        var login = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(login.Token);
        var initial = JsonDocument.Parse(await (await adminClient.GetAsync("/api/admin/home-carousel")).Content.ReadAsStringAsync()).RootElement;
        var items = initial.GetProperty("items").EnumerateArray()
            .Select(item => new
            {
                Type = item.GetProperty("type").GetString()!,
                Id = item.GetProperty("id").GetInt32()
            })
            .ToList();
        items.Should().Contain(item => item.Type == "banner");
        items.Count.Should().BeGreaterThan(1);

        var reordered = items.Take(items.Count - 1).Prepend(items[^1]).ToList();

        try
        {
            var update = await adminClient.PutAsJsonAsync("/api/admin/home-carousel/order", new
            {
                items = reordered.Select(item => new { type = item.Type, id = item.Id })
            });
            update.StatusCode.Should().Be(HttpStatusCode.OK, await update.Content.ReadAsStringAsync());

            var ordered = JsonDocument.Parse(await update.Content.ReadAsStringAsync()).RootElement.GetProperty("items").EnumerateArray().ToList();
            ordered.First().GetProperty("type").GetString().Should().Be(items[^1].Type);
            ordered.First().GetProperty("id").GetInt32().Should().Be(items[^1].Id);
            ordered.Select(item => item.GetProperty("sortOrder").GetInt32()).Should().BeInAscendingOrder();
        }
        finally
        {
            await adminClient.PutAsJsonAsync("/api/admin/home-carousel/order", new
            {
                items = items.Select(item => new { type = item.Type, id = item.Id })
            });
        }
    }
}
