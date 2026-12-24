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
    public async Task AccountOrder_ShouldExposeOriginalAndMemberPrice_ForResourceOrder()
    {
        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);

        int resourceId;
        decimal originalPrice;
        decimal memberPrice;
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var resource = await db.Resources.AsNoTracking()
                .Where(x => x.IsActive
                    && x.PublishedAt <= DateTime.UtcNow
                    && x.MemberPrice > 0
                    && x.MemberPrice < x.Price)
                .OrderBy(x => x.Id)
                .Select(x => new { x.Id, x.Price, x.MemberPrice })
                .FirstAsync();
            resourceId = resource.Id;
            originalPrice = resource.Price;
            memberPrice = resource.MemberPrice;
        }

        var created = await buyerClient.PostAsJsonAsync("/api/orders/resource", new { resourceId });
        created.StatusCode.Should().Be(HttpStatusCode.OK, await created.Content.ReadAsStringAsync());
        var orderNo = JsonDocument.Parse(await created.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString();

        var orders = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/orders")).Content.ReadAsStringAsync()).RootElement;
        var order = orders.EnumerateArray().First(x => x.GetProperty("orderNo").GetString() == orderNo);

        order.GetProperty("originalAmount").GetDecimal().Should().Be(originalPrice);
        order.GetProperty("memberPrice").GetDecimal().Should().Be(memberPrice);
    }
}
