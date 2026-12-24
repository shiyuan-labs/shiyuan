using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task PurchasedUser_CanRateResource_AndRatingAppearsInDetail()
    {
        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);

        var page = await _client.GetFromJsonAsync<ResourcePageDto>("/api/resources?page=1&pageSize=100", JsonOptions);
        var resource = page!.Items
            .Where(item => item.Price > 0 && item.Price <= 800 && (item.InventoryAvailable ?? 1) > 0)
            .OrderBy(item => item.Price)
            .First();

        var order = await buyerClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = resource.Id });
        order.StatusCode.Should().Be(HttpStatusCode.OK);
        var orderNo = JsonDocument.Parse(await order.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString();
        (await buyerClient.PostAsync($"/api/orders/{orderNo}/pay", null)).StatusCode.Should().Be(HttpStatusCode.OK);

        var validRating = await buyerClient.PostAsJsonAsync($"/api/resources/{resource.Id}/comments", new
        {
            content = "已验证购买，资源可用",
            rating = 5
        });
        validRating.StatusCode.Should().Be(HttpStatusCode.OK);

        var comments = JsonDocument.Parse(await (await _client.GetAsync($"/api/resources/{resource.Id}/comments")).Content.ReadAsStringAsync()).RootElement;
        var mine = comments.EnumerateArray().First(x => x.GetProperty("content").GetString() == "已验证购买，资源可用");
        mine.GetProperty("rating").GetInt32().Should().Be(5);
        mine.GetProperty("verifiedPurchase").GetBoolean().Should().BeTrue();
        mine.TryGetProperty("userId", out _).Should().BeFalse();
        mine.TryGetProperty("moderationStatus", out _).Should().BeFalse();
        mine.GetProperty("isMine").GetBoolean().Should().BeFalse();

        var buyerComments = JsonDocument.Parse(await (await buyerClient.GetAsync($"/api/resources/{resource.Id}/comments")).Content.ReadAsStringAsync()).RootElement;
        var buyerView = buyerComments.EnumerateArray().First(x => x.GetProperty("content").GetString() == "已验证购买，资源可用");
        buyerView.GetProperty("isMine").GetBoolean().Should().BeTrue();

        var commentId = mine.GetProperty("id").GetInt32();
        var followUp = await buyerClient.PostAsJsonAsync($"/api/resources/{resource.Id}/comments/{commentId}/follow-up", new
        {
            content = "使用一周后补充：文档完整，交付链接仍可打开。"
        });
        followUp.StatusCode.Should().Be(HttpStatusCode.OK);
        var followUpPayload = JsonDocument.Parse(await followUp.Content.ReadAsStringAsync()).RootElement;
        followUpPayload.GetProperty("followUpContent").GetString().Should().Contain("使用一周后补充");
        followUpPayload.GetProperty("followUpAt").GetDateTime().Should().BeCloseTo(DateTime.UtcNow, TimeSpan.FromMinutes(1));

        var detail = JsonDocument.Parse(await (await _client.GetAsync($"/api/resources/{resource.Slug}")).Content.ReadAsStringAsync()).RootElement;
        detail.GetProperty("rating").GetProperty("count").GetInt32().Should().BeGreaterThan(0);
        detail.GetProperty("rating").GetProperty("average").GetDecimal().Should().BeGreaterThan(0);

        var stranger = await RegisterAndLoginAsync();
        using var strangerClient = CreateAuthorizedClient(stranger.Token);
        var rejected = await strangerClient.PostAsJsonAsync($"/api/resources/{resource.Id}/comments", new
        {
            content = "未购买也想评分",
            rating = 4
        });
        rejected.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var invalidRating = await buyerClient.PostAsJsonAsync($"/api/resources/{resource.Id}/comments", new
        {
            content = "超出范围的评分",
            rating = 6
        });
        invalidRating.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var strangerFollowUp = await strangerClient.PostAsJsonAsync($"/api/resources/{resource.Id}/comments/{commentId}/follow-up", new
        {
            content = "不是自己的评论"
        });
        strangerFollowUp.StatusCode.Should().Be(HttpStatusCode.Forbidden);

        var emptyFollowUp = await buyerClient.PostAsJsonAsync($"/api/resources/{resource.Id}/comments/{commentId}/follow-up", new
        {
            content = " "
        });
        emptyFollowUp.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task CommentMarkup_ShouldBeSanitizedPendingAndDeletableByOwner()
    {
        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);
        var page = await _client.GetFromJsonAsync<ResourcePageDto>("/api/resources?page=1&pageSize=20", JsonOptions);
        var resource = page!.Items.First();

        var created = await buyerClient.PostAsJsonAsync($"/api/resources/{resource.Id}/comments", new
        {
            content = "<b>安全测试评论</b>"
        });
        created.StatusCode.Should().Be(HttpStatusCode.OK, await created.Content.ReadAsStringAsync());
        var createdPayload = JsonDocument.Parse(await created.Content.ReadAsStringAsync()).RootElement;
        createdPayload.GetProperty("moderationStatus").GetString().Should().Be("PendingReview");
        var commentId = createdPayload.GetProperty("commentId").GetInt32();

        var ownerComments = JsonDocument.Parse(await (await buyerClient.GetAsync($"/api/resources/{resource.Id}/comments")).Content.ReadAsStringAsync()).RootElement;
        var mine = ownerComments.EnumerateArray().First(x => x.GetProperty("id").GetInt32() == commentId);
        mine.GetProperty("content").GetString().Should().Be("安全测试评论");
        mine.GetProperty("pendingReview").GetBoolean().Should().BeTrue();

        var guestComments = JsonDocument.Parse(await (await _client.GetAsync($"/api/resources/{resource.Id}/comments")).Content.ReadAsStringAsync()).RootElement;
        guestComments.EnumerateArray().Should().NotContain(x => x.GetProperty("id").GetInt32() == commentId);

        (await buyerClient.DeleteAsync($"/api/resources/{resource.Id}/comments/{commentId}")).StatusCode.Should().Be(HttpStatusCode.OK);
        var afterDelete = JsonDocument.Parse(await (await buyerClient.GetAsync($"/api/resources/{resource.Id}/comments")).Content.ReadAsStringAsync()).RootElement;
        afterDelete.EnumerateArray().Should().NotContain(x => x.GetProperty("id").GetInt32() == commentId);
    }
}
