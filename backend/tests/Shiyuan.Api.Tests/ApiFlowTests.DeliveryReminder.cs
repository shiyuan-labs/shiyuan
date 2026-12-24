using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Platform;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task DeliveryReminder_ShouldSendOnce_ForExpiringOrExhaustedGrant()
    {
        var buyer = await RegisterAndLoginAsync();
        var page = await _client.GetFromJsonAsync<ResourcePageDto>("/api/resources?page=1&pageSize=1", JsonOptions);
        var resource = page!.Items.First();

        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var now = DateTime.UtcNow;
        db.ResourceDeliveryGrants.Add(new ResourceDeliveryGrant
        {
            UserId = buyer.User.Id,
            ResourceItemId = resource.Id,
            ExpiresAt = now.AddDays(2),
            RemainingOpenCount = 0,
            IsActive = true
        });
        await db.SaveChangesAsync();

        (await DeliveryExpiryReminderService.ProcessAsync(db, now)).Should().Be(1);
        (await db.Notices.CountAsync(x => x.UserId == buyer.User.Id && x.Title == "交付次数已用完")).Should().Be(1);
        (await DeliveryExpiryReminderService.ProcessAsync(db, now.AddHours(1))).Should().Be(0);
    }

    [Fact]
    public async Task AdminResource_ShouldRejectInvalidDeliveryUrl()
    {
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);
        var categories = await _client.GetFromJsonAsync<List<JsonElement>>("/api/categories", JsonOptions);
        var categoryId = categories!.First().GetProperty("id").GetInt32();

        var response = await adminClient.PostAsJsonAsync("/api/admin/resources", new
        {
            title = "非法链接资源",
            slug = $"invalid-url-{Guid.NewGuid():N}"[..24],
            summary = "测试",
            description = "测试",
            coverImage = "",
            categoryId,
            price = 10m,
            memberPrice = 8m,
            isFeatured = false,
            vipIncluded = false,
            demoUrl = "javascript:alert(1)",
            panUrl = "not-a-url",
            extractionCode = "",
            tags = ""
        });

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await response.Content.ReadAsStringAsync()).Should().Contain("http/https");
    }
}
