using FluentAssertions;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Platform.Recommendations;

namespace Shiyuan.Api.Tests;

public class ResourceRecommenderTests
{
    [Fact]
    public void Ranks_tag_and_title_similar_resources_first()
    {
        var source = Resource(1, "星尘武侠手游整站方案", "手游,武侠,GM后台", 299m);
        var similar = Resource(2, "星尘武侠手游整站方案 二开版", "手游,武侠,GM后台", 299m, sales: 200, views: 2000);
        var sameTagsOtherCategory = Resource(3, "传奇手游服务端", "手游,武侠,GM后台", 299m, categoryId: 2, sales: 100, views: 1000);
        var unrelated = Resource(4, "霜火端游服务端", "端游,服务端,数据库", 368m, sales: 300, views: 3000);

        var result = ResourceRecommender.Rank(source, new[] { similar, sameTagsOtherCategory, unrelated }, new Dictionary<int, ResourceRating>(), new HashSet<int>(), 3);

        result.Should().HaveCount(3);
        result[0].Id.Should().Be(2);
        result.Should().NotContain(x => x.Id == source.Id);
    }

    [Fact]
    public void Demotes_already_purchased_candidates()
    {
        var source = Resource(1, "手游源码合集", "手游,源码", 199m);
        var purchased = Resource(2, "手游源码合集 进阶版", "手游,源码", 199m, sales: 10, views: 100);
        var available = Resource(3, "手游源码合集 标准版", "手游,源码", 199m, sales: 10, views: 100);

        var result = ResourceRecommender.Rank(source, new[] { purchased, available }, new Dictionary<int, ResourceRating>(), new HashSet<int> { 2 }, 2);

        result[0].Id.Should().Be(3);
        result[1].Id.Should().Be(2);
    }

    [Fact]
    public void Falls_back_to_popularity_when_content_signals_are_missing()
    {
        var source = Resource(1, "无标签资源", string.Empty, 100m);
        var popular = Resource(2, "普通资源 A", string.Empty, 100m, sales: 500, views: 5000);
        var quiet = Resource(3, "普通资源 B", string.Empty, 100m, sales: 1, views: 10);

        var result = ResourceRecommender.Rank(source, new[] { quiet, popular }, new Dictionary<int, ResourceRating>(), new HashSet<int>(), 2);

        result[0].Id.Should().Be(2);
    }

    private static ResourceItem Resource(
        int id,
        string title,
        string tags,
        decimal price,
        int categoryId = 1,
        int sales = 0,
        int views = 0) => new()
    {
        Id = id,
        Title = title,
        Summary = $"{title} 的资源简介",
        Slug = $"resource-{id}",
        CategoryId = categoryId,
        Tags = tags,
        Price = price,
        MemberPrice = price,
        Sales = sales,
        Views = views,
        InventoryCapacity = 999,
        IsActive = true,
        CreatedAt = DateTime.UtcNow.AddDays(-30),
        UpdatedAt = DateTime.UtcNow.AddDays(-5)
    };
}
