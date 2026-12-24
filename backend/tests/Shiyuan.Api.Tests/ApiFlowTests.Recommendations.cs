using System.Net;
using System.Text.Json;
using FluentAssertions;
using Microsoft.Extensions.DependencyInjection;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task ResourceDetail_Returns_RelatedResources_RankedBySimilarity()
    {
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var source = new ResourceItem
            {
                Title = "推荐算法源资源",
                Slug = $"recommend-source-{Guid.NewGuid():N}",
                Summary = "推荐算法测试源资源",
                CategoryId = 1,
                Tags = "推荐测试,唯一标签甲,唯一标签乙",
                Price = 188,
                MemberPrice = 168,
                InventoryCapacity = 999,
                Sales = 1,
                Views = 1,
                IsActive = true,
                CreatedAt = DateTime.UtcNow.AddDays(-10)
            };
            var similar = new ResourceItem
            {
                Title = "推荐算法源资源 相似版",
                Slug = $"recommend-similar-{Guid.NewGuid():N}",
                Summary = "推荐算法源资源相似版本",
                CategoryId = 1,
                Tags = "推荐测试,唯一标签甲,唯一标签乙",
                Price = 188,
                MemberPrice = 168,
                InventoryCapacity = 999,
                Sales = 500,
                Views = 5000,
                IsActive = true,
                CreatedAt = DateTime.UtcNow.AddDays(-10)
            };
            var unrelated = new ResourceItem
            {
                Title = "完全无关的端游服务端",
                Slug = $"recommend-unrelated-{Guid.NewGuid():N}",
                Summary = "端游数据库部署",
                CategoryId = 2,
                Tags = "端游,数据库,部署",
                Price = 388,
                MemberPrice = 368,
                InventoryCapacity = 999,
                Sales = 900,
                Views = 9000,
                IsActive = true,
                CreatedAt = DateTime.UtcNow.AddDays(-10)
            };
            db.Resources.AddRange(source, similar, unrelated);
            await db.SaveChangesAsync();

            var detail = JsonDocument.Parse(await (await _client.GetAsync($"/api/resources/{source.Slug}")).Content.ReadAsStringAsync()).RootElement;
            var related = detail.GetProperty("related").EnumerateArray().ToList();

            related.Should().HaveCount(3);
            related.Should().NotContain(x => x.GetProperty("id").GetInt32() == source.Id);
            related[0].GetProperty("id").GetInt32().Should().Be(similar.Id);
            related.Should().NotContain(x => x.GetProperty("id").GetInt32() == unrelated.Id);
        }
    }
}
