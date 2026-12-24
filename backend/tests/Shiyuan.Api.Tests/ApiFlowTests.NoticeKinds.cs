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
    public async Task Notices_ShouldSplitAnnouncementsFromSystemMessages_AndExposePopupSettings()
    {
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);
        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);

        var create = await adminClient.PostAsJsonAsync("/api/admin/notices", new
        {
            title = "弹窗公告测试",
            summary = "公告摘要",
            content = "公告正文",
            linkUrl = "/vip",
            badge = "重要",
            level = "Warning",
            targetScope = "All",
            sortOrder = 1,
            isPinned = true,
            isPopup = true,
            isActive = true,
            closeMode = "confirm",
            confirmText = "我已知晓",
            reopenPolicy = "delay",
            reopenDelaySeconds = 60
        });
        create.StatusCode.Should().Be(HttpStatusCode.OK, await create.Content.ReadAsStringAsync());
        var created = JsonDocument.Parse(await create.Content.ReadAsStringAsync()).RootElement;
        var announcementId = created.GetProperty("id").GetInt32();
        created.GetProperty("kind").GetString().Should().Be("announcement");
        created.GetProperty("closeMode").GetString().Should().Be("confirm");
        created.GetProperty("confirmText").GetString().Should().Be("我已知晓");
        created.GetProperty("reopenPolicy").GetString().Should().Be("delay");
        created.GetProperty("reopenDelaySeconds").GetInt32().Should().Be(60);

        using var scope = _factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var systemNotice = new Notice
        {
            Kind = NoticeKind.System,
            UserId = buyer.User.Id,
            Title = "系统消息测试",
            Summary = "系统消息摘要",
            Content = "系统消息正文",
            Level = NoticeLevel.Info,
            TargetScope = "User",
            IsActive = true
        };
        db.Notices.Add(systemNotice);
        await db.SaveChangesAsync();

        var adminNotices = JsonDocument.Parse(await (await adminClient.GetAsync("/api/admin/notices?page=1&pageSize=100")).Content.ReadAsStringAsync()).RootElement;
        var adminItems = adminNotices.GetProperty("items").EnumerateArray().ToList();
        adminItems.Should().Contain(x => x.GetProperty("id").GetInt32() == announcementId);
        adminItems.Should().NotContain(x => x.GetProperty("id").GetInt32() == systemNotice.Id);

        var announcements = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/notices?kind=announcement")).Content.ReadAsStringAsync()).RootElement;
        announcements.GetProperty("items").EnumerateArray().Should().Contain(x => x.GetProperty("id").GetInt32() == announcementId);
        announcements.GetProperty("items").EnumerateArray().Should().NotContain(x => x.GetProperty("id").GetInt32() == systemNotice.Id);

        var systemMessages = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/notices?kind=system")).Content.ReadAsStringAsync()).RootElement;
        systemMessages.GetProperty("items").EnumerateArray().Should().Contain(x => x.GetProperty("id").GetInt32() == systemNotice.Id);
        systemMessages.GetProperty("items").EnumerateArray().Should().NotContain(x => x.GetProperty("id").GetInt32() == announcementId);

        var popupAnnouncements = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/notices?kind=announcement&popupOnly=true")).Content.ReadAsStringAsync()).RootElement;
        popupAnnouncements.GetProperty("items").EnumerateArray().Should().Contain(x => x.GetProperty("id").GetInt32() == announcementId);
        popupAnnouncements.GetProperty("items").EnumerateArray().Should().OnlyContain(x => x.GetProperty("isPopup").GetBoolean());

        (await buyerClient.PostAsync($"/api/account/notices/{announcementId}/read", null)).StatusCode.Should().Be(HttpStatusCode.OK);
        var readAnnouncement = JsonDocument.Parse(await (await buyerClient.GetAsync($"/api/account/notices?kind=announcement")).Content.ReadAsStringAsync()).RootElement;
        readAnnouncement.GetProperty("items").EnumerateArray().Single(x => x.GetProperty("id").GetInt32() == announcementId).GetProperty("isRead").GetBoolean().Should().BeTrue();

        (await adminClient.DeleteAsync($"/api/admin/notices/{announcementId}")).StatusCode.Should().Be(HttpStatusCode.OK);
        db.Notices.Remove(systemNotice);
        await db.SaveChangesAsync();
    }
}
