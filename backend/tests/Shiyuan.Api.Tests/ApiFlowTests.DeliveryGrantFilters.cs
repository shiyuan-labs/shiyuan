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
    public async Task DeliveryGrants_ShouldDefaultToReissueNeeded_AndSearchAcrossAllByEmailOrOrderNo()
    {
        var user = await RegisterAndLoginAsync();
        var marker = Guid.NewGuid().ToString("N");
        var orderNo = $"T{marker[..12]}";

        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var resources = await db.Resources.OrderBy(x => x.Id).Take(3).ToListAsync();
        var order = new Order
        {
            OrderNo = orderNo,
            UserId = user.User.Id,
            Type = OrderType.Resource,
            Status = OrderStatus.Paid,
            Title = "交付补发筛选测试",
            OriginalAmount = 0,
            PayableAmount = 0,
            CreatedAt = DateTime.UtcNow
        };
        db.Orders.Add(order);
        await db.SaveChangesAsync();

        var expired = new ResourceDeliveryGrant { UserId = user.User.Id, ResourceItemId = resources[0].Id, OrderId = order.Id, ExpiresAt = DateTime.UtcNow.AddDays(-1), RemainingOpenCount = 0, IsActive = true };
        var exhausted = new ResourceDeliveryGrant { UserId = user.User.Id, ResourceItemId = resources[1].Id, OrderId = order.Id, ExpiresAt = DateTime.UtcNow.AddDays(30), RemainingOpenCount = 0, IsActive = true };
        var available = new ResourceDeliveryGrant { UserId = user.User.Id, ResourceItemId = resources[2].Id, OrderId = order.Id, ExpiresAt = DateTime.UtcNow.AddDays(30), RemainingOpenCount = 5, IsActive = true };
        db.ResourceDeliveryGrants.AddRange(expired, exhausted, available);
        await db.SaveChangesAsync();

        try
        {
            var admin = await LoginAsync("admin@shiyuan.local", "Admin123!");
            using var adminClient = CreateAuthorizedClient(admin.Token);

            var pending = JsonDocument.Parse(await (await adminClient.GetAsync("/api/admin/delivery-grants?needsReissue=true&page=1&pageSize=100")).Content.ReadAsStringAsync()).RootElement;
            var pendingIds = pending.GetProperty("items").EnumerateArray().Select(x => x.GetProperty("id").GetInt32()).ToHashSet();
            pendingIds.Should().Contain(new[] { expired.Id, exhausted.Id });
            pendingIds.Should().NotContain(available.Id);

            var byEmail = JsonDocument.Parse(await (await adminClient.GetAsync($"/api/admin/delivery-grants?needsReissue=true&search={Uri.EscapeDataString(user.User.Email)}&page=1&pageSize=100")).Content.ReadAsStringAsync()).RootElement;
            var emailIds = byEmail.GetProperty("items").EnumerateArray().Select(x => x.GetProperty("id").GetInt32()).ToHashSet();
            emailIds.Should().Contain(new[] { expired.Id, exhausted.Id, available.Id });

            var byOrder = JsonDocument.Parse(await (await adminClient.GetAsync($"/api/admin/delivery-grants?search={orderNo}&page=1&pageSize=100")).Content.ReadAsStringAsync()).RootElement;
            var orderIds = byOrder.GetProperty("items").EnumerateArray().Select(x => x.GetProperty("id").GetInt32()).ToHashSet();
            orderIds.Should().Contain(new[] { expired.Id, exhausted.Id, available.Id });
        }
        finally
        {
            db.ResourceDeliveryGrants.RemoveRange(expired, exhausted, available);
            db.Orders.Remove(order);
            await db.SaveChangesAsync();
        }
    }

    [Fact]
    public async Task DeliveryReissue_ShouldOnlyRunOnceUnderConcurrency()
    {
        var user = await RegisterAndLoginAsync();
        using var authClient = CreateAuthorizedClient(user.Token);
        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var resource = await db.Resources.OrderBy(x => x.Id).FirstAsync();
        var order = new Order
        {
            OrderNo = $"C{Guid.NewGuid():N}"[..18],
            UserId = user.User.Id,
            Type = OrderType.Resource,
            Status = OrderStatus.Paid,
            Title = "交付补发并发测试",
            OriginalAmount = 0,
            PayableAmount = 0,
            CreatedAt = DateTime.UtcNow,
            PaidAt = DateTime.UtcNow,
            Items = [new OrderItem { ResourceItemId = resource.Id, SnapshotTitle = resource.Title, Price = 0 }]
        };
        db.Orders.Add(order);
        await db.SaveChangesAsync();
        var grant = new ResourceDeliveryGrant
        {
            UserId = user.User.Id,
            ResourceItemId = resource.Id,
            OrderId = order.Id,
            ExpiresAt = DateTime.UtcNow.AddDays(-1),
            RemainingOpenCount = 0,
            LastOpenedAt = DateTime.UtcNow.AddDays(-10),
            GraceUntil = null,
            ReissueCount = 0,
            IsActive = true
        };
        db.ResourceDeliveryGrants.Add(grant);
        await db.SaveChangesAsync();

        try
        {
            var responses = await Task.WhenAll(
                authClient.PostAsync($"/api/resources/{resource.Slug}/delivery-reissue", null),
                authClient.PostAsync($"/api/resources/{resource.Slug}/delivery-reissue", null));

            responses.Count(response => response.StatusCode == HttpStatusCode.OK).Should().Be(1);
            responses.Count(response => response.StatusCode == HttpStatusCode.BadRequest).Should().Be(1);

            await db.Entry(grant).ReloadAsync();
            grant.ReissueCount.Should().Be(1);
            grant.RemainingOpenCount.Should().Be(resource.DeliveryMaxOpenCount);
        }
        finally
        {
            db.ResourceDeliveryGrants.Remove(grant);
            db.Orders.Remove(order);
            await db.SaveChangesAsync();
        }
    }
}
