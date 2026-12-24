using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task Admin_CanHideRestoreAndDeleteComments()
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

        var marker = $"评论治理验证 {string.Join("-", Guid.NewGuid().ToString("N").Chunk(4).Select(chars => new string(chars)))}";
        var created = await buyerClient.PostAsJsonAsync($"/api/resources/{resource.Id}/comments", new
        {
            content = marker,
            rating = 4
        });
        created.StatusCode.Should().Be(HttpStatusCode.OK);

        var publicComments = JsonDocument.Parse(await (await _client.GetAsync($"/api/resources/{resource.Id}/comments")).Content.ReadAsStringAsync()).RootElement;
        var comment = publicComments.EnumerateArray().Single(x => x.GetProperty("content").GetString() == marker);
        var commentId = comment.GetProperty("id").GetInt32();

        var login = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(login.Token);
        var adminList = JsonDocument.Parse(await (await adminClient.GetAsync($"/api/admin/comments?search={Uri.EscapeDataString(marker)}&page=1&pageSize=100")).Content.ReadAsStringAsync()).RootElement;
        var adminComment = adminList.GetProperty("items").EnumerateArray().First(x => x.GetProperty("id").GetInt32() == commentId);
        adminComment.GetProperty("resourceTitle").GetString().Should().Be(resource.Title);
        adminComment.GetProperty("resourcePrice").GetDecimal().Should().Be(resource.Price);
        adminComment.GetProperty("resourceCategoryName").GetString().Should().NotBeNullOrWhiteSpace();
        adminComment.GetProperty("slug").GetString().Should().Be(resource.Slug);
        adminComment.GetProperty("userEmail").GetString().Should().Be(buyer.User.Email);
        adminComment.GetProperty("isHidden").GetBoolean().Should().BeFalse();

        var hidden = await adminClient.PutAsJsonAsync($"/api/admin/comments/{commentId}/visibility", new { hidden = true, reason = "包含广告内容" });
        hidden.StatusCode.Should().Be(HttpStatusCode.OK);
        var hiddenPayload = JsonDocument.Parse(await hidden.Content.ReadAsStringAsync()).RootElement;
        hiddenPayload.GetProperty("isHidden").GetBoolean().Should().BeTrue();
        hiddenPayload.GetProperty("hiddenReason").GetString().Should().Be("包含广告内容");

        var afterHide = JsonDocument.Parse(await (await _client.GetAsync($"/api/resources/{resource.Id}/comments")).Content.ReadAsStringAsync()).RootElement;
        afterHide.EnumerateArray().Any(x => x.GetProperty("id").GetInt32() == commentId).Should().BeFalse();

        var hiddenList = JsonDocument.Parse(await (await adminClient.GetAsync("/api/admin/comments?hidden=true&page=1&pageSize=100")).Content.ReadAsStringAsync()).RootElement;
        hiddenList.GetProperty("items").EnumerateArray().Any(x => x.GetProperty("id").GetInt32() == commentId).Should().BeTrue();

        var restored = await adminClient.PutAsJsonAsync($"/api/admin/comments/{commentId}/visibility", new { hidden = false, reason = "" });
        restored.StatusCode.Should().Be(HttpStatusCode.OK);
        var afterRestore = JsonDocument.Parse(await (await _client.GetAsync($"/api/resources/{resource.Id}/comments")).Content.ReadAsStringAsync()).RootElement;
        afterRestore.EnumerateArray().Any(x => x.GetProperty("id").GetInt32() == commentId).Should().BeTrue();

        var deleted = await adminClient.DeleteAsync($"/api/admin/comments/{commentId}");
        deleted.StatusCode.Should().Be(HttpStatusCode.OK);
        var afterDelete = JsonDocument.Parse(await (await _client.GetAsync($"/api/resources/{resource.Id}/comments")).Content.ReadAsStringAsync()).RootElement;
        afterDelete.EnumerateArray().Any(x => x.GetProperty("id").GetInt32() == commentId).Should().BeFalse();
    }
}

public partial class ApiFlowTests
{
    [Fact]
    public async Task Admin_CanChangeUserRole_WithoutSendingAvatarUrl()
    {
        var admin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(admin.Token);
        var target = await RegisterAndLoginAsync();

        var update = await adminClient.PutAsJsonAsync($"/api/admin/users/{target.User.Id}", new
        {
            name = target.User.Name,
            role = "Admin",
            isDisabled = false
        });
        update.StatusCode.Should().Be(System.Net.HttpStatusCode.OK, await update.Content.ReadAsStringAsync());
        var payload = JsonDocument.Parse(await update.Content.ReadAsStringAsync()).RootElement;
        payload.GetProperty("role").GetString().Should().Be("Admin");
        payload.GetProperty("avatarUrl").GetString().Should().Be(target.User.AvatarUrl);
    }
}
