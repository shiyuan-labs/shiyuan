using System.Net;
using System.Net.Http.Headers;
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
    public async Task UserTicket_ShouldSupportEditThreadReopenAndThreeDayVisibility()
    {
        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);

        var create = await buyerClient.PostAsJsonAsync("/api/account/tickets", new
        {
            subject = "需要补充截图的工单",
            category = "General",
            priority = "High",
            orderNo = "",
            content = "第一版问题描述"
        });
        create.StatusCode.Should().Be(HttpStatusCode.OK);
        var ticketId = JsonDocument.Parse(await create.Content.ReadAsStringAsync()).RootElement.GetProperty("id").GetInt32();

        var detail = JsonDocument.Parse(await (await buyerClient.GetAsync($"/api/account/tickets/{ticketId}")).Content.ReadAsStringAsync()).RootElement;
        detail.GetProperty("ticket").GetProperty("content").GetString().Should().Be("第一版问题描述");
        detail.GetProperty("canEdit").GetBoolean().Should().BeTrue();
        detail.GetProperty("messages").GetArrayLength().Should().Be(0);

        var edit = await buyerClient.PutAsJsonAsync($"/api/account/tickets/{ticketId}", new
        {
            subject = "补充截图后的工单",
            content = "第二版问题描述，包含更多上下文"
        });
        edit.StatusCode.Should().Be(HttpStatusCode.OK);
        var edited = JsonDocument.Parse(await edit.Content.ReadAsStringAsync()).RootElement;
        edited.GetProperty("ticket").GetProperty("subject").GetString().Should().Be("补充截图后的工单");
        edited.GetProperty("messages").GetArrayLength().Should().Be(1);

        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);
        var adminDetail = JsonDocument.Parse(await (await adminClient.GetAsync($"/api/admin/tickets/{ticketId}")).Content.ReadAsStringAsync()).RootElement;
        adminDetail.GetProperty("ticket").GetProperty("content").GetString().Should().Contain("第二版问题描述");
        adminDetail.GetProperty("user").GetProperty("email").GetString().Should().Be(buyer.User.Email);
        adminDetail.GetProperty("messages").GetArrayLength().Should().Be(1);

        var reply = await adminClient.PutAsJsonAsync($"/api/admin/tickets/{ticketId}", new
        {
            status = "Processing",
            priority = "High",
            assignee = "售后专员A",
            adminReply = "已收到，请保持电话畅通。"
        });
        reply.StatusCode.Should().Be(HttpStatusCode.OK);

        var afterAdmin = JsonDocument.Parse(await (await buyerClient.GetAsync($"/api/account/tickets/{ticketId}")).Content.ReadAsStringAsync()).RootElement;
        afterAdmin.GetProperty("canEdit").GetBoolean().Should().BeFalse();
        afterAdmin.GetProperty("messages").EnumerateArray().Any(x => x.GetProperty("senderRole").GetString() == "Admin" && x.GetProperty("content").GetString()!.Contains("已收到")).Should().BeTrue();
        afterAdmin.GetProperty("statusHistory").EnumerateArray().Any(x => x.GetProperty("fromStatus").GetString() == "Open" && x.GetProperty("toStatus").GetString() == "Processing").Should().BeTrue();
        var changeNote = afterAdmin.GetProperty("statusHistory").EnumerateArray()
            .First(x => x.GetProperty("toStatus").GetString() == "Processing")
            .GetProperty("note").GetString();
        changeNote.Should().Contain("处理中");
        changeNote.Should().NotContain("Processing");

        var forbiddenEdit = await buyerClient.PutAsJsonAsync($"/api/account/tickets/{ticketId}", new
        {
            subject = "不应修改",
            content = "不应修改"
        });
        forbiddenEdit.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var buyerReply = await buyerClient.PostAsJsonAsync($"/api/account/tickets/{ticketId}/messages", new { content = "补充说明：截图已上传。" });
        buyerReply.StatusCode.Should().Be(HttpStatusCode.OK);
        JsonDocument.Parse(await buyerReply.Content.ReadAsStringAsync()).RootElement
            .GetProperty("messages").EnumerateArray().Any(x => x.GetProperty("senderRole").GetString() == "User" && x.GetProperty("content").GetString()!.Contains("截图已上传")).Should().BeTrue();

        var close = await buyerClient.PostAsync($"/api/account/tickets/{ticketId}/close", null);
        close.StatusCode.Should().Be(HttpStatusCode.OK);
        var closed = JsonDocument.Parse(await close.Content.ReadAsStringAsync()).RootElement;
        closed.GetProperty("status").GetString().Should().Be("Closed");

        var reopen = await buyerClient.PostAsJsonAsync($"/api/account/tickets/{ticketId}/messages", new { content = "关闭后发现问题仍然存在，请继续处理。" });
        reopen.StatusCode.Should().Be(HttpStatusCode.OK);
        var reopened = JsonDocument.Parse(await reopen.Content.ReadAsStringAsync()).RootElement;
        reopened.GetProperty("ticket").GetProperty("status").GetString().Should().Be("Open");
        reopened.GetProperty("statusHistory").EnumerateArray().Any(x =>
            x.GetProperty("fromStatus").GetString() == "Closed" && x.GetProperty("toStatus").GetString() == "Open").Should().BeTrue();

        var second = await buyerClient.PostAsJsonAsync("/api/account/tickets", new
        {
            subject = "三天前的旧工单",
            category = "General",
            priority = "Low",
            orderNo = "",
            content = "该工单关闭后超过三天，用户列表不再展示。"
        });
        var secondTicketId = JsonDocument.Parse(await second.Content.ReadAsStringAsync()).RootElement.GetProperty("id").GetInt32();
        (await buyerClient.PostAsync($"/api/account/tickets/{secondTicketId}/close", null)).StatusCode.Should().Be(HttpStatusCode.OK);

        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var oldTicket = await db.CustomerServiceTickets.FirstAsync(x => x.Id == secondTicketId);
            oldTicket.ResolvedAt = DateTime.UtcNow.AddDays(-4);
            oldTicket.UpdatedAt = DateTime.UtcNow.AddDays(-4);
            await db.SaveChangesAsync();
        }

        var userTickets = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/tickets")).Content.ReadAsStringAsync()).RootElement;
        userTickets.EnumerateArray().Any(x => x.GetProperty("id").GetInt32() == secondTicketId).Should().BeFalse();
        (await buyerClient.GetAsync($"/api/account/tickets/{secondTicketId}")).StatusCode.Should().Be(HttpStatusCode.NotFound);

        var adminTickets = JsonDocument.Parse(await (await adminClient.GetAsync("/api/admin/tickets?page=1&pageSize=100")).Content.ReadAsStringAsync()).RootElement;
        adminTickets.GetProperty("items").EnumerateArray().Any(x => x.GetProperty("id").GetInt32() == secondTicketId).Should().BeTrue();
    }

    [Fact]
    public async Task ResolvedTicketAutoClose_ShouldCloseAfterThreeHoursWithoutNewReply()
    {
        var buyer = await RegisterAndLoginAsync();
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var now = DateTime.UtcNow;
            var stale = new CustomerServiceTicket
            {
                UserId = buyer.User.Id,
                Subject = "已解决且三小时无回复",
                Content = "应自动关闭",
                Status = TicketStatus.Resolved,
                ResolvedAt = now.AddHours(-4),
                UpdatedAt = now.AddHours(-4)
            };
            var active = new CustomerServiceTicket
            {
                UserId = buyer.User.Id,
                Subject = "已解决但刚有回复",
                Content = "不应自动关闭",
                Status = TicketStatus.Resolved,
                ResolvedAt = now.AddHours(-4),
                UpdatedAt = now.AddHours(-4)
            };
            db.CustomerServiceTickets.AddRange(stale, active);
            await db.SaveChangesAsync();
            db.TicketMessages.Add(new TicketMessage
            {
                TicketId = active.Id,
                UserId = buyer.User.Id,
                SenderRole = "User",
                SenderName = buyer.User.Name,
                Content = "刚刚补充了说明",
                CreatedAt = now.AddMinutes(-10)
            });
            await db.SaveChangesAsync();

            var closed = await ResolvedTicketAutoCloseService.ProcessAsync(db, now);
            closed.Should().Be(1);
            (await db.CustomerServiceTickets.FindAsync(stale.Id))!.Status.Should().Be(TicketStatus.Closed);
            (await db.CustomerServiceTickets.FindAsync(active.Id))!.Status.Should().Be(TicketStatus.Resolved);
            db.TicketStatusHistories.Any(x => x.TicketId == stale.Id
                && x.FromStatus == TicketStatus.Resolved
                && x.ToStatus == TicketStatus.Closed
                && x.ChangedByRole == "System").Should().BeTrue();
        }
    }
}
