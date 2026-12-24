using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task User_ShouldCloseOwnTicket_ButNotAnotherUsersTicket()
    {
        var owner = await RegisterAndLoginAsync();
        using var ownerClient = CreateAuthorizedClient(owner.Token);

        var create = await ownerClient.PostAsJsonAsync("/api/account/tickets", new
        {
            subject = "用户自行关闭工单",
            category = "General",
            priority = "Medium",
            orderNo = "",
            content = "确认后由用户自己关闭。"
        });
        create.StatusCode.Should().Be(HttpStatusCode.OK);
        var ticketId = JsonDocument.Parse(await create.Content.ReadAsStringAsync()).RootElement.GetProperty("id").GetInt32();

        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);
        var adminNotices = JsonDocument.Parse(await (await adminClient.GetAsync("/api/account/notices?kind=admin")).Content.ReadAsStringAsync()).RootElement;
        var adminNotice = adminNotices.GetProperty("items").EnumerateArray()
            .First(x => x.GetProperty("referenceType").GetString() == "Ticket" && x.GetProperty("referenceId").GetInt32() == ticketId);
        adminNotice.GetProperty("processingStatus").GetString().Should().Be("Pending");
        adminNotice.GetProperty("title").GetString().Should().Be("新的客服工单");

        var stranger = await RegisterAndLoginAsync();
        using var strangerClient = CreateAuthorizedClient(stranger.Token);
        var forbiddenClose = await strangerClient.PostAsync($"/api/account/tickets/{ticketId}/close", null);
        forbiddenClose.StatusCode.Should().Be(HttpStatusCode.NotFound);

        var close = await ownerClient.PostAsync($"/api/account/tickets/{ticketId}/close", null);
        close.StatusCode.Should().Be(HttpStatusCode.OK);
        var closed = JsonDocument.Parse(await close.Content.ReadAsStringAsync()).RootElement;
        closed.GetProperty("status").GetString().Should().Be("Closed");
        closed.TryGetProperty("resolvedAt", out var resolvedAt).Should().BeTrue();
        resolvedAt.GetString().Should().NotBeNullOrWhiteSpace();

        var closeAgain = await ownerClient.PostAsync($"/api/account/tickets/{ticketId}/close", null);
        closeAgain.StatusCode.Should().Be(HttpStatusCode.OK);
        JsonDocument.Parse(await closeAgain.Content.ReadAsStringAsync()).RootElement.GetProperty("status").GetString().Should().Be("Closed");

        var tickets = JsonDocument.Parse(await (await ownerClient.GetAsync("/api/account/tickets")).Content.ReadAsStringAsync()).RootElement;
        tickets.EnumerateArray().First(x => x.GetProperty("id").GetInt32() == ticketId)
            .GetProperty("status").GetString().Should().Be("Closed");

        var processedNotices = JsonDocument.Parse(await (await adminClient.GetAsync("/api/account/notices?kind=admin")).Content.ReadAsStringAsync()).RootElement;
        var processedNotice = processedNotices.GetProperty("items").EnumerateArray()
            .First(x => x.GetProperty("referenceType").GetString() == "Ticket" && x.GetProperty("referenceId").GetInt32() == ticketId);
        processedNotice.GetProperty("processingStatus").GetString().Should().Be("Processed");
        processedNotice.GetProperty("processResult").GetString().Should().Contain("用户已自行关闭");
    }
}
