using System.Net;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task PublicArticles_ShouldOnlyExposePublishedStatus()
    {
        var suffix = Guid.NewGuid().ToString("N")[..8];
        var draftSlug = $"article-draft-{suffix}";
        var publishedSlug = $"article-published-{suffix}";

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Articles.AddRange(
                new Article
                {
                    Title = $"文章草稿 {suffix}",
                    Slug = draftSlug,
                    Excerpt = "草稿",
                    Content = "草稿正文",
                    Type = ArticleType.Guide,
                    Status = ArticleStatus.Draft,
                    CreatedAt = DateTime.UtcNow
                },
                new Article
                {
                    Title = $"文章已发布 {suffix}",
                    Slug = publishedSlug,
                    Excerpt = "已发布",
                    Content = "已发布正文",
                    Type = ArticleType.Guide,
                    Status = ArticleStatus.Published,
                    PublishedAt = DateTime.UtcNow,
                    CreatedAt = DateTime.UtcNow
                });
            await db.SaveChangesAsync();
        }

        try
        {
            var list = JsonDocument.Parse(await (await _client.GetAsync("/api/articles")).Content.ReadAsStringAsync()).RootElement;
            list.EnumerateArray().Should().NotContain(x => x.GetProperty("slug").GetString() == draftSlug);
            list.EnumerateArray().Should().Contain(x => x.GetProperty("slug").GetString() == publishedSlug);

            (await _client.GetAsync($"/api/articles/{draftSlug}")).StatusCode.Should().Be(HttpStatusCode.NotFound);
            (await _client.GetAsync($"/api/articles/{publishedSlug}")).StatusCode.Should().Be(HttpStatusCode.OK);
        }
        finally
        {
            using var scope = _factory.Services.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Articles.RemoveRange(db.Articles.Where(x => x.Slug == draftSlug || x.Slug == publishedSlug));
            await db.SaveChangesAsync();
        }
    }
}
