using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.Extensions.DependencyInjection;
using Shiyuan.Api.Data;


namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task Admin_ShouldManagePaymentChannels_AndDisabledWalletChannelShouldBlockPayment()
    {
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);

        var create = await adminClient.PostAsJsonAsync("/api/admin/payment-channels", new
        {
            name = "微信支付",
            code = $"wechat-{Guid.NewGuid():N}"[..18],
            provider = "WechatPay",
            description = "公众号与站内移动支付场景",
            badge = "推荐",
            sortOrder = 2,
            isActive = true,
            supportsResource = true,
            supportsMembership = true
        });

        create.StatusCode.Should().Be(HttpStatusCode.OK);
        var channelId = JsonDocument.Parse(await create.Content.ReadAsStringAsync()).RootElement.GetProperty("id").GetInt32();

        var publicChannels = JsonDocument.Parse(await (await _client.GetAsync("/api/payment-channels?orderType=Resource")).Content.ReadAsStringAsync()).RootElement;
        publicChannels.EnumerateArray().Any(x => x.GetProperty("id").GetInt32() == channelId).Should().BeTrue();

        var walletChannel = JsonDocument.Parse(await (await adminClient.GetAsync("/api/admin/payment-channels")).Content.ReadAsStringAsync()).RootElement
            .EnumerateArray()
            .First(x => x.GetProperty("code").GetString() == "wallet");
        var walletId = walletChannel.GetProperty("id").GetInt32();

        var disableWallet = await adminClient.PutAsJsonAsync($"/api/admin/payment-channels/{walletId}", new
        {
            name = walletChannel.GetProperty("name").GetString(),
            code = walletChannel.GetProperty("code").GetString(),
            provider = walletChannel.GetProperty("provider").GetString(),
            description = walletChannel.GetProperty("description").GetString(),
            badge = walletChannel.GetProperty("badge").GetString(),
            sortOrder = walletChannel.GetProperty("sortOrder").GetInt32(),
            isActive = false,
            supportsResource = walletChannel.GetProperty("supportsResource").GetBoolean(),
            supportsMembership = walletChannel.GetProperty("supportsMembership").GetBoolean()
        });
        disableWallet.StatusCode.Should().Be(HttpStatusCode.OK);

        var login = await RegisterAndLoginAsync();
        using var authClient = CreateAuthorizedClient(login.Token);
        var resources = await GetAllResourcesAsync();
        var target = resources!.First(x => x.VipIncluded == false);
        var order = await authClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = target.Id });
        order.StatusCode.Should().Be(HttpStatusCode.OK);
        var orderNo = JsonDocument.Parse(await order.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString();

        var pay = await authClient.PostAsync($"/api/orders/{orderNo}/pay", null);
        pay.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var body = await pay.Content.ReadAsStringAsync();
        body.Should().Contain("余额支付通道未启用");

        var restoreWallet = await adminClient.PutAsJsonAsync($"/api/admin/payment-channels/{walletId}", new
        {
            name = walletChannel.GetProperty("name").GetString(),
            code = walletChannel.GetProperty("code").GetString(),
            provider = walletChannel.GetProperty("provider").GetString(),
            description = walletChannel.GetProperty("description").GetString(),
            badge = walletChannel.GetProperty("badge").GetString(),
            sortOrder = walletChannel.GetProperty("sortOrder").GetInt32(),
            isActive = true,
            supportsResource = walletChannel.GetProperty("supportsResource").GetBoolean(),
            supportsMembership = walletChannel.GetProperty("supportsMembership").GetBoolean()
        });
        restoreWallet.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task User_ShouldCreateTicketAndRefundRequest_AndAdminShouldApproveRefundToWallet()
    {
        var login = await RegisterAndLoginAsync();
        using var authClient = CreateAuthorizedClient(login.Token);

        var resources = await GetAllResourcesAsync();
        var target = resources!.First(x => x.VipIncluded == false);

        var order = await authClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = target.Id });
        order.StatusCode.Should().Be(HttpStatusCode.OK);
        var orderNo = JsonDocument.Parse(await order.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString();

        var beforeDashboard = JsonDocument.Parse(await (await authClient.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement;
        var beforeBalance = beforeDashboard.GetProperty("user").GetProperty("walletBalance").GetDecimal();

        var pay = await authClient.PostAsync($"/api/orders/{orderNo}/pay", null);
        pay.StatusCode.Should().Be(HttpStatusCode.OK);

        var createTicket = await authClient.PostAsJsonAsync("/api/account/tickets", new
        {
            subject = "资源无法正常使用",
            category = "AfterSales",
            priority = "High",
            orderNo,
            content = "已付款，但希望申请售后与处理建议。"
        });
        createTicket.StatusCode.Should().Be(HttpStatusCode.OK);
        var ticketId = JsonDocument.Parse(await createTicket.Content.ReadAsStringAsync()).RootElement.GetProperty("id").GetInt32();

        var tickets = JsonDocument.Parse(await (await authClient.GetAsync("/api/account/tickets")).Content.ReadAsStringAsync()).RootElement;
        tickets.EnumerateArray().Any(x => x.GetProperty("id").GetInt32() == ticketId && x.GetProperty("orderNo").GetString() == orderNo).Should().BeTrue();

        var createRefund = await authClient.PostAsJsonAsync("/api/account/refunds", new
        {
            orderNo,
            reason = "资源与描述不符，希望退款",
            detail = "演示用例：发起退款并同步售后流转。"
        });
        createRefund.StatusCode.Should().Be(HttpStatusCode.OK);
        var refundId = JsonDocument.Parse(await createRefund.Content.ReadAsStringAsync()).RootElement.GetProperty("id").GetInt32();

        var refunds = JsonDocument.Parse(await (await authClient.GetAsync("/api/account/refunds")).Content.ReadAsStringAsync()).RootElement;
        refunds.EnumerateArray().Any(x => x.GetProperty("id").GetInt32() == refundId && x.GetProperty("orderNo").GetString() == orderNo).Should().BeTrue();

        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);

        var adminNotices = JsonDocument.Parse(await (await adminClient.GetAsync("/api/account/notices?kind=admin")).Content.ReadAsStringAsync()).RootElement;
        var adminNoticeItems = adminNotices.GetProperty("items").EnumerateArray().ToList();
        var ticketNotice = adminNoticeItems.First(x => x.GetProperty("referenceType").GetString() == "Ticket" && x.GetProperty("referenceId").GetInt32() == ticketId);
        ticketNotice.GetProperty("processingStatus").GetString().Should().Be("Pending");
        ticketNotice.GetProperty("title").GetString().Should().Be("新的客服工单");
        var refundNotice = adminNoticeItems.First(x => x.GetProperty("referenceType").GetString() == "RefundRequest" && x.GetProperty("referenceId").GetInt32() == refundId);
        refundNotice.GetProperty("processingStatus").GetString().Should().Be("Pending");
        refundNotice.GetProperty("title").GetString().Should().Be("新的退款申请");

        var adminTickets = JsonDocument.Parse(await (await adminClient.GetAsync("/api/admin/tickets?page=1&pageSize=100")).Content.ReadAsStringAsync()).RootElement;
        adminTickets.GetProperty("items").EnumerateArray().Any(x => x.GetProperty("id").GetInt32() == ticketId).Should().BeTrue();

        var ticketResource = JsonDocument.Parse(await (await adminClient.GetAsync($"/api/admin/tickets/{ticketId}/resource")).Content.ReadAsStringAsync()).RootElement;
        ticketResource.GetProperty("purchased").GetBoolean().Should().BeTrue();
        ticketResource.GetProperty("user").GetProperty("email").GetString().Should().Be(login.User.Email);
        ticketResource.GetProperty("order").GetProperty("orderNo").GetString().Should().Be(orderNo);
        ticketResource.GetProperty("resource").GetProperty("id").GetInt32().Should().Be(target.Id);
        ticketResource.GetProperty("resource").GetProperty("title").GetString().Should().Be(target.Title);
        ticketResource.GetProperty("delivery").GetProperty("status").GetString().Should().Be("available");

        var replyTicket = await adminClient.PutAsJsonAsync($"/api/admin/tickets/{ticketId}", new
        {
            status = "Resolved",
            priority = "High",
            assignee = "售后专员A",
            adminReply = "已核实问题，退款单已进入审批。"
        });
        replyTicket.StatusCode.Should().Be(HttpStatusCode.OK);
        var repliedTicket = JsonDocument.Parse(await replyTicket.Content.ReadAsStringAsync()).RootElement;
        repliedTicket.GetProperty("firstRespondedAt").GetDateTime().Should().BeCloseTo(DateTime.UtcNow, TimeSpan.FromMinutes(1));
        repliedTicket.GetProperty("slaHours").GetInt32().Should().Be(4);
        repliedTicket.GetProperty("slaBreached").GetBoolean().Should().BeFalse();

        var processedTicketNotices = JsonDocument.Parse(await (await adminClient.GetAsync("/api/account/notices?kind=admin")).Content.ReadAsStringAsync()).RootElement;
        processedTicketNotices.GetProperty("items").EnumerateArray()
            .First(x => x.GetProperty("referenceType").GetString() == "Ticket" && x.GetProperty("referenceId").GetInt32() == ticketId)
            .GetProperty("processingStatus").GetString().Should().Be("Processed");

        var approveRefund = await adminClient.PutAsJsonAsync($"/api/admin/refunds/{refundId}", new
        {
            status = "Approved",
            adminNote = "演示审批通过，金额退回站内钱包。"
        });
        approveRefund.StatusCode.Should().Be(HttpStatusCode.OK);

        var processedRefundNotices = JsonDocument.Parse(await (await adminClient.GetAsync("/api/account/notices?kind=admin")).Content.ReadAsStringAsync()).RootElement;
        processedRefundNotices.GetProperty("items").EnumerateArray()
            .First(x => x.GetProperty("referenceType").GetString() == "RefundRequest" && x.GetProperty("referenceId").GetInt32() == refundId)
            .GetProperty("processingStatus").GetString().Should().Be("Processed");

        var afterDashboard = JsonDocument.Parse(await (await authClient.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement;
        var afterBalance = afterDashboard.GetProperty("user").GetProperty("walletBalance").GetDecimal();
        afterBalance.Should().Be(beforeBalance);

        var orders = JsonDocument.Parse(await (await authClient.GetAsync("/api/account/orders")).Content.ReadAsStringAsync()).RootElement;
        var refundedOrder = orders.EnumerateArray().First(x => x.GetProperty("orderNo").GetString() == orderNo);
        refundedOrder.GetProperty("status").GetString().Should().Be("Refunded");
        refundedOrder.GetProperty("resourceSlug").GetString().Should().Be(target.Slug);

        var approvedRefunds = JsonDocument.Parse(await (await adminClient.GetAsync("/api/admin/refunds?page=1&pageSize=100")).Content.ReadAsStringAsync()).RootElement;
        approvedRefunds.GetProperty("items").EnumerateArray().First(x => x.GetProperty("id").GetInt32() == refundId).GetProperty("status").GetString().Should().Be("Approved");
    }

}
