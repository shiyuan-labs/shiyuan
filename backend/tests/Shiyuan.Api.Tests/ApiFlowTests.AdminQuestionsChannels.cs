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
    public async Task AdminQuestions_ShouldReturnSeededQuestions_ForAdminConsole()
    {
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);

        var response = await adminClient.GetAsync("/api/admin/questions");
        var body = await response.Content.ReadAsStringAsync();

        response.StatusCode.Should().Be(HttpStatusCode.OK, $"后台问答接口返回异常：{body}");
        using var document = JsonDocument.Parse(body);
        document.RootElement.ValueKind.Should().Be(JsonValueKind.Array);
        document.RootElement.GetArrayLength().Should().BeGreaterThan(0);
        document.RootElement.EnumerateArray().Any(x => x.GetProperty("content").GetString() == "是否包含会员折扣逻辑？").Should().BeTrue();
    }

    [Fact]
    public async Task AdminQuestions_ShouldKeepQuestionVisible_WhenReferencedResourceIsMissing()
    {
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            db.Questions.Add(new Shiyuan.Api.Domain.ResourceQuestion
            {
                ResourceItemId = 999999,
                UserId = 1,
                Content = "孤儿资源问答",
                Reply = null,
                IsPublic = false,
                CreatedAt = DateTime.UtcNow
            });
            await db.SaveChangesAsync();
        }

        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);

        var response = await adminClient.GetAsync("/api/admin/questions");
        var body = await response.Content.ReadAsStringAsync();

        response.StatusCode.Should().Be(HttpStatusCode.OK, $"后台问答接口返回异常：{body}");
        using var document = JsonDocument.Parse(body);
        var orphanQuestion = document.RootElement.EnumerateArray().FirstOrDefault(x => x.GetProperty("content").GetString() == "孤儿资源问答");
        orphanQuestion.ValueKind.Should().Be(JsonValueKind.Object);
        orphanQuestion.GetProperty("resourceTitle").ValueKind.Should().Be(JsonValueKind.Null);
        orphanQuestion.GetProperty("user").GetProperty("name").GetString().Should().Be("站长");
    }
    [Fact]
    public async Task Admin_CanEditQuestionVisibilityAndViewReplyDetails()
    {
        var user = await RegisterAndLoginAsync();
        using var userClient = CreateAuthorizedClient(user.Token);
        var marker = $"问答详情验证 {Guid.NewGuid():N}";
        (await userClient.PostAsJsonAsync("/api/questions", new { resourceId = 1, content = marker })).StatusCode.Should().Be(HttpStatusCode.OK);

        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);

        var list = JsonDocument.Parse(await (await adminClient.GetAsync($"/api/admin/questions?search={Uri.EscapeDataString(marker)}&page=1&pageSize=20")).Content.ReadAsStringAsync()).RootElement;
        var question = list.GetProperty("items").EnumerateArray().Single(x => x.GetProperty("content").GetString() == marker);
        var id = question.GetProperty("id").GetInt32();
        question.GetProperty("isPublic").GetBoolean().Should().BeTrue();

        (await adminClient.PutAsJsonAsync($"/api/admin/questions/{id}/visibility", new { isPublic = false })).StatusCode.Should().Be(HttpStatusCode.OK);
        var hidden = JsonDocument.Parse(await (await _client.GetAsync("/api/questions")).Content.ReadAsStringAsync()).RootElement;
        hidden.EnumerateArray().Should().NotContain(x => x.GetProperty("id").GetInt32() == id);

        var replyText = "这是完整的回复详情，包含操作步骤与注意事项。";
        (await adminClient.PutAsJsonAsync($"/api/admin/questions/{id}/reply", new { reply = replyText, isPublic = false })).StatusCode.Should().Be(HttpStatusCode.OK);
        var visible = JsonDocument.Parse(await (await adminClient.GetAsync($"/api/admin/questions?search={Uri.EscapeDataString(replyText)}&page=1&pageSize=20")).Content.ReadAsStringAsync()).RootElement;
        var replyItem = visible.GetProperty("items").EnumerateArray().Single(x => x.GetProperty("id").GetInt32() == id);
        replyItem.GetProperty("reply").GetString().Should().Be(replyText);
        replyItem.GetProperty("repliedAt").ValueKind.Should().NotBe(JsonValueKind.Null);

        (await adminClient.PutAsJsonAsync($"/api/admin/questions/{id}/visibility", new { isPublic = true })).StatusCode.Should().Be(HttpStatusCode.OK);
        var publicItems = JsonDocument.Parse(await (await _client.GetAsync("/api/questions")).Content.ReadAsStringAsync()).RootElement;
        publicItems.EnumerateArray().Single(x => x.GetProperty("id").GetInt32() == id).GetProperty("reply").GetString().Should().Be(replyText);
    }


    [Fact]
    public async Task PublicQuestions_ShouldAllowOptionalResourceSearchAndResourceScopedRoute()
    {
        var user = await RegisterAndLoginAsync();
        using var userClient = CreateAuthorizedClient(user.Token);
        var resources = await GetAllResourcesAsync();
        var resource = resources.First();

        var marker = $"无关联资源问题 {Guid.NewGuid():N}";
        var general = await userClient.PostAsJsonAsync("/api/questions", new { content = marker });
        general.StatusCode.Should().Be(HttpStatusCode.OK, await general.Content.ReadAsStringAsync());

        var publicList = JsonDocument.Parse(await (await _client.GetAsync("/api/questions")).Content.ReadAsStringAsync()).RootElement;
        var item = publicList.EnumerateArray().Single(x => x.GetProperty("content").GetString() == marker);
        item.GetProperty("resourceItemId").ValueKind.Should().Be(JsonValueKind.Null);

        var options = JsonDocument.Parse(await (await _client.GetAsync($"/api/resources/options?search={Uri.EscapeDataString(resource.Title)}")).Content.ReadAsStringAsync()).RootElement;
        options.EnumerateArray().Should().Contain(x => x.GetProperty("id").GetInt32() == resource.Id);

        var scopedMarker = $"资源详情提问 {Guid.NewGuid():N}";
        var scoped = await userClient.PostAsJsonAsync($"/api/resources/{resource.Id}/questions", new { content = scopedMarker });
        scoped.StatusCode.Should().Be(HttpStatusCode.OK, await scoped.Content.ReadAsStringAsync());

        var invalid = await userClient.PostAsJsonAsync("/api/questions", new { resourceId = 999999, content = "无效资源问题" });
        invalid.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }
}
