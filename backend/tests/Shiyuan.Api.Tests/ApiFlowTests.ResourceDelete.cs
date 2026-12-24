using System.Net;
using System.Net.Http.Json;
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
    public async Task Admin_DeleteResource_ShouldCleanDependentsAndPreserveOrderSnapshot()
    {
        var admin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(admin.Token);
        var buyer = await RegisterAndLoginAsync();

        var categories = JsonDocument.Parse(await (await _client.GetAsync("/api/categories")).Content.ReadAsStringAsync()).RootElement;
        var categoryId = categories.EnumerateArray().First().GetProperty("id").GetInt32();
        var slug = $"delete-resource-{Guid.NewGuid():N}"[..34];
        var create = await adminClient.PostAsJsonAsync("/api/admin/resources", new
        {
            title = "待删除资源",
            slug,
            summary = "删除测试",
            description = "删除测试",
            coverImage = "https://example.com/cover.png",
            categoryId,
            price = 10m,
            memberPrice = 8m,
            isFeatured = false,
            vipIncluded = false,
            demoUrl = "https://example.com/demo",
            panUrl = "https://pan.example.com/resource",
            extractionCode = "TEST",
            tags = "删除,测试"
        });
        create.StatusCode.Should().Be(HttpStatusCode.OK, await create.Content.ReadAsStringAsync());
        var resourceId = JsonDocument.Parse(await create.Content.ReadAsStringAsync()).RootElement.GetProperty("id").GetInt32();

        int orderId;
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var order = new Order
            {
                OrderNo = $"DEL-{Guid.NewGuid():N}",
                UserId = buyer.User.Id,
                Type = OrderType.Resource,
                Status = OrderStatus.Paid,
                OriginalAmount = 10m,
                PayableAmount = 10m,
                Title = "待删除资源订单",
                CreatedAt = DateTime.UtcNow.AddMinutes(-5),
                PaidAt = DateTime.UtcNow.AddMinutes(-5)
            };
            db.Orders.Add(order);
            await db.SaveChangesAsync();
            orderId = order.Id;

            db.OrderItems.Add(new OrderItem
            {
                OrderId = order.Id,
                ResourceItemId = resourceId,
                SnapshotTitle = "待删除资源",
                Price = 10m,
                Quantity = 1
            });
            db.Favorites.Add(new Favorite { UserId = buyer.User.Id, ResourceItemId = resourceId });
            db.Comments.Add(new Comment
            {
                ResourceItemId = resourceId,
                UserId = buyer.User.Id,
                Content = "删除测试评论",
                ModerationStatus = ModerationStatus.Approved
            });
            var grant = new ResourceDeliveryGrant
            {
                UserId = buyer.User.Id,
                ResourceItemId = resourceId,
                ExpiresAt = DateTime.UtcNow.AddDays(30),
                RemainingOpenCount = 5,
                IsActive = true
            };
            db.ResourceDeliveryGrants.Add(grant);
            db.Questions.Add(new ResourceQuestion
            {
                ResourceItemId = resourceId,
                UserId = buyer.User.Id,
                Content = "删除测试问答",
                IsPublic = true
            });
            db.Coupons.Add(new Coupon
            {
                Name = "删除测试券",
                Code = $"DEL-{Guid.NewGuid():N}"[..18],
                DiscountType = CouponDiscountType.FixedAmount,
                DiscountValue = 1m,
                MinimumOrderAmount = 0m,
                ApplicableResourceIds = resourceId.ToString(),
                IsActive = true
            });
            db.ResourceBundles.Add(new ResourceBundle
            {
                Title = "删除测试组合包",
                Slug = $"delete-bundle-{Guid.NewGuid():N}"[..30],
                ResourceIds = resourceId.ToString(),
                IsActive = true
            });
            await db.SaveChangesAsync();
            db.ResourceDeliveryOpenLogs.Add(new ResourceDeliveryOpenLog
            {
                GrantId = grant.Id,
                UserId = buyer.User.Id,
                ResourceItemId = resourceId,
                Result = "Success",
                CreatedAt = DateTime.UtcNow
            });
            await db.SaveChangesAsync();
        }

        var delete = await adminClient.DeleteAsync($"/api/admin/resources/{resourceId}");
        delete.StatusCode.Should().Be(HttpStatusCode.OK, await delete.Content.ReadAsStringAsync());
        JsonDocument.Parse(await delete.Content.ReadAsStringAsync()).RootElement.GetProperty("deleted").GetBoolean().Should().BeTrue();

        using var verifyScope = _factory.Services.CreateScope();
        var verifyDb = verifyScope.ServiceProvider.GetRequiredService<AppDbContext>();
        (await verifyDb.Resources.AnyAsync(x => x.Id == resourceId)).Should().BeFalse();
        (await verifyDb.OrderItems.AsNoTracking().SingleAsync(x => x.OrderId == orderId))
            .ResourceItemId.Should().BeNull();
        (await verifyDb.Favorites.AnyAsync(x => x.ResourceItemId == resourceId)).Should().BeFalse();
        (await verifyDb.Comments.AnyAsync(x => x.ResourceItemId == resourceId)).Should().BeFalse();
        (await verifyDb.ResourceDeliveryGrants.AnyAsync(x => x.ResourceItemId == resourceId)).Should().BeFalse();
        (await verifyDb.ResourceDeliveryOpenLogs.AnyAsync(x => x.ResourceItemId == resourceId)).Should().BeFalse();
        (await verifyDb.Questions.AsNoTracking().SingleAsync(x => x.Content == "删除测试问答"))
            .ResourceItemId.Should().BeNull();
        var coupon = await verifyDb.Coupons.AsNoTracking().SingleAsync(x => x.Name == "删除测试券");
        coupon.IsActive.Should().BeFalse();
        coupon.ApplicableResourceIds.Should().BeEmpty();
        var bundle = await verifyDb.ResourceBundles.AsNoTracking().SingleAsync(x => x.Title == "删除测试组合包");
        bundle.IsActive.Should().BeFalse();
        bundle.ResourceIds.Should().BeEmpty();
        (await verifyDb.AuditLogs.AsNoTracking().AnyAsync(x => x.Action == "ResourceDeleted" && x.TargetId == resourceId.ToString()))
            .Should().BeTrue();

        // Keep the shared test database reconciliation-clean: this fixture
        // inserted a paid order directly without a matching wallet ledger.
        await verifyDb.OrderItems.Where(x => x.OrderId == orderId).ExecuteDeleteAsync();
        await verifyDb.Orders.Where(x => x.Id == orderId).ExecuteDeleteAsync();
        await verifyDb.Questions.Where(x => x.Content == "删除测试问答").ExecuteDeleteAsync();
    }

    [Fact]
    public async Task Admin_DeleteResource_ShouldRejectWhenOpenGroupBuyExists()
    {
        var admin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(admin.Token);
        var categories = JsonDocument.Parse(await (await _client.GetAsync("/api/categories")).Content.ReadAsStringAsync()).RootElement;
        var categoryId = categories.EnumerateArray().First().GetProperty("id").GetInt32();
        var create = await adminClient.PostAsJsonAsync("/api/admin/resources", new
        {
            title = "拼团资源",
            slug = $"group-delete-{Guid.NewGuid():N}"[..30],
            summary = "拼团删除测试",
            description = "拼团删除测试",
            coverImage = "https://example.com/cover.png",
            categoryId,
            price = 10m,
            memberPrice = 8m,
            demoUrl = "https://example.com/demo",
            panUrl = "https://pan.example.com/resource",
            extractionCode = "TEST",
            tags = "拼团"
        });
        create.StatusCode.Should().Be(HttpStatusCode.OK, await create.Content.ReadAsStringAsync());
        var resourceId = JsonDocument.Parse(await create.Content.ReadAsStringAsync()).RootElement.GetProperty("id").GetInt32();

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.GroupBuyTeams.Add(new GroupBuyTeam
            {
                CampaignId = 1,
                ResourceItemId = resourceId,
                LeaderUserId = 1,
                RequiredSize = 2,
                GroupPrice = 1m,
                Status = GroupBuyTeamStatus.Open,
                ExpiresAt = DateTime.UtcNow.AddHours(1)
            });
            await db.SaveChangesAsync();
        }

        var delete = await adminClient.DeleteAsync($"/api/admin/resources/{resourceId}");
        delete.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await delete.Content.ReadAsStringAsync()).Should().Contain("进行中的拼团");
    }
}
