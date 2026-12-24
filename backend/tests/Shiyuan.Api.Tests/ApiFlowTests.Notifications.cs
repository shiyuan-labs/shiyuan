using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Platform.Notifications;
using Shiyuan.Api.Platform.Outbox;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task NotificationHandlers_ShouldBeIdempotent()
    {
        var buyer = await RegisterAndLoginAsync();
        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var handler = new OrderPaidNotificationHandler(db);
        var eventId = Guid.NewGuid();
        var payload = JsonSerializer.Serialize(
            new OrderPaidNotification(buyer.User.Id, "R-NOTIFY-1", "通知测试资源", 12.5m, false),
            new JsonSerializerOptions(JsonSerializerDefaults.Web));

        await handler.HandleAsync(eventId, payload, CancellationToken.None);
        await handler.HandleAsync(eventId, payload, CancellationToken.None);

        var notices = await db.Notices.Where(x => x.EventId == eventId).ToListAsync();
        notices.Should().ContainSingle();
        notices[0].Title.Should().Be("支付成功");
        notices[0].Kind.Should().Be(NoticeKind.System);
    }

    [Fact]
    public async Task Payment_ShouldPublishOutboxEvent_AndAdminCanInspectDeadLetters()
    {
        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);
        var page = await _client.GetFromJsonAsync<ResourcePageDto>("/api/resources?page=1&pageSize=100", JsonOptions);
        var resource = page!.Items.Where(x => x.Price > 0 && x.Price <= 800 && (x.InventoryAvailable ?? 1) > 0).OrderBy(x => x.Price).First();

        var created = await buyerClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = resource.Id });
        created.StatusCode.Should().Be(HttpStatusCode.OK);
        var orderNo = JsonDocument.Parse(await created.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString();
        (await buyerClient.PostAsync($"/api/orders/{orderNo}/pay", null)).StatusCode.Should().Be(HttpStatusCode.OK);

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            (await db.OutboxMessages.CountAsync(x => x.EventType == NotificationEventTypes.OrderPaid)).Should().BeGreaterThan(0);
            db.OutboxMessages.Add(new OutboxMessage
            {
                EventId = Guid.NewGuid(),
                EventType = "test.dead",
                Payload = "{}",
                Status = OutboxStatuses.Dead,
                RetryCount = 5,
                LastError = "test dead letter",
                NextRetryAt = DateTime.UtcNow.AddYears(100)
            });
            await db.SaveChangesAsync();
        }

        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);
        var deadLetters = JsonDocument.Parse(await (await adminClient.GetAsync("/api/admin/outbox?status=Dead")).Content.ReadAsStringAsync()).RootElement;
        deadLetters.EnumerateArray().Should().Contain(x => x.GetProperty("eventType").GetString() == "test.dead");
    }
}
