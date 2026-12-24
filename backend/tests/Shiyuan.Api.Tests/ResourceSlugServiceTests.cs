using FluentAssertions;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Platform.Resources;

namespace Shiyuan.Api.Tests;

public class ResourceSlugServiceTests
{
    [Fact]
    public async Task Backfill_ShouldReplaceUuidSlugsAndRecordAliases()
    {
        await using var connection = new SqliteConnection("Data Source=:memory:");
        await connection.OpenAsync();
        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseSqlite(connection)
            .Options;
        await using var db = new AppDbContext(options);
        await db.Database.EnsureCreatedAsync();

        var category = new Category { Name = "测试分类", Slug = "test-category" };
        db.Categories.Add(category);
        await db.SaveChangesAsync();

        var firstOld = Guid.NewGuid().ToString();
        var secondOld = Guid.NewGuid().ToString();
        db.Resources.AddRange(
            new ResourceItem
            {
                Title = "传奇手游服务端 完整版",
                Slug = firstOld,
                CategoryId = category.Id,
                Price = 10m,
                IsActive = true,
                PublishedAt = DateTime.UtcNow.AddDays(-1)
            },
            new ResourceItem
            {
                Title = "传奇手游服务端 完整版",
                Slug = secondOld,
                CategoryId = category.Id,
                Price = 10m,
                IsActive = true,
                PublishedAt = DateTime.UtcNow.AddDays(-1)
            },
            new ResourceItem
            {
                Title = "手动设置的英文 Slug",
                Slug = "manual-slug",
                CategoryId = category.Id,
                Price = 10m,
                IsActive = true,
                PublishedAt = DateTime.UtcNow.AddDays(-1)
            });
        await db.SaveChangesAsync();

        var changed = await ResourceSlugService.BackfillAsync(db);

        changed.Should().Be(2);
        var resources = await db.Resources.OrderBy(x => x.Id).ToListAsync();
        resources[0].Slug.Should().Be("传奇手游服务端-完整版");
        resources[1].Slug.Should().StartWith("传奇手游服务端-完整版-");
        resources[2].Slug.Should().Be("manual-slug");
        var aliases = await db.ResourceSlugAliases.Select(x => x.Slug).ToListAsync();
        aliases.Should().Contain(new[] { firstOld, secondOld });
    }
}
