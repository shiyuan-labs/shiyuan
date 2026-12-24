using System.Net.Http.Json;
using FluentAssertions;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task ResourceSearch_ShouldApplyPriceVipAndStockFilters()
    {
        var priceFiltered = await _client.GetFromJsonAsync<ResourcePageDto>(
            "/api/resources?minPrice=50&maxPrice=100&page=1&pageSize=100", JsonOptions);
        priceFiltered.Should().NotBeNull();
        priceFiltered!.Items.Should().OnlyContain(item => item.Price >= 50 && item.Price <= 100);

        var vipFiltered = await _client.GetFromJsonAsync<ResourcePageDto>(
            "/api/resources?vipOnly=true&page=1&pageSize=100", JsonOptions);
        vipFiltered.Should().NotBeNull();
        vipFiltered!.Items.Should().OnlyContain(item => item.VipIncluded);

        var inStock = await _client.GetFromJsonAsync<ResourcePageDto>(
            "/api/resources?inStock=true&page=1&pageSize=100", JsonOptions);
        inStock.Should().NotBeNull();
        inStock!.Items.Should().OnlyContain(item => (item.InventoryAvailable ?? 0) > 0);

        var excluded = await _client.GetFromJsonAsync<ResourcePageDto>(
            "/api/resources?page=1&pageSize=10&excludeIds=1,2", JsonOptions);
        excluded.Should().NotBeNull();
        excluded!.Items.Should().NotContain(item => item.Id == 1 || item.Id == 2);
        excluded.Total.Should().BeGreaterThan(0);

        var synonym = await _client.GetFromJsonAsync<ResourcePageDto>(
            "/api/resources?search=源代码&page=1&pageSize=50", JsonOptions);
        synonym.Should().NotBeNull();
        synonym!.Items.Should().NotBeEmpty();

        var relevance = await _client.GetFromJsonAsync<ResourcePageDto>(
            "/api/resources?search=支付&sort=relevance&page=1&pageSize=20", JsonOptions);
        relevance.Should().NotBeNull();
        if (relevance!.Items.Count > 0)
        {
            relevance.Items.First().Title.Should().Contain("支付");
        }

        var typo = await _client.GetFromJsonAsync<ResourcePageDto>(
            "/api/resources?search=手油&page=1&pageSize=20", JsonOptions);
        typo.Should().NotBeNull();
        typo!.Items.Should().BeEmpty();
        typo.Suggestion.Should().Be("手游");
    }
}
