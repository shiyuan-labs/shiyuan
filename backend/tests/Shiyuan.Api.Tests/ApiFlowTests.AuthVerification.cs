using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task VerificationCode_ShouldIssueAndRegisterWithCode()
    {
        var email = $"verify-{Guid.NewGuid():N}@shiyuan.local";
        var codeResponse = await _client.PostAsJsonAsync("/api/auth/verification-code", new
        {
            email,
            purpose = "register"
        });
        codeResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        var payload = await codeResponse.Content.ReadFromJsonAsync<JsonElement>(JsonOptions);
        var code = payload.GetProperty("devCode").GetString();
        code.Should().NotBeNullOrWhiteSpace();
        code!.Length.Should().Be(6);

        var register = await _client.PostAsJsonAsync("/api/auth/register", new
        {
            name = "验证码用户",
            email,
            password = "Demo123!",
            verificationCode = code,
            acceptedTerms = true
        });
        register.StatusCode.Should().Be(HttpStatusCode.OK);

        var reuse = await _client.PostAsJsonAsync("/api/auth/register", new
        {
            name = "验证码用户2",
            email,
            password = "Demo123!",
            verificationCode = code,
            acceptedTerms = true
        });
        reuse.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task VerificationCode_ShouldRejectWrongCodeAndAllowRetry()
    {
        var email = $"verify-wrong-{Guid.NewGuid():N}@shiyuan.local";
        var codeResponse = await _client.PostAsJsonAsync("/api/auth/verification-code", new
        {
            email,
            purpose = "register"
        });
        codeResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        var payload = await codeResponse.Content.ReadFromJsonAsync<JsonElement>(JsonOptions);
        var code = payload.GetProperty("devCode").GetString()!;

        var wrong = await _client.PostAsJsonAsync("/api/auth/register", new
        {
            name = "错误验证码",
            email,
            password = "Demo123!",
            verificationCode = "000000",
            acceptedTerms = true
        });
        wrong.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var correct = await _client.PostAsJsonAsync("/api/auth/register", new
        {
            name = "正确验证码",
            email,
            password = "Demo123!",
            verificationCode = code,
            acceptedTerms = true
        });
        correct.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task LoginWithEmailCode_ShouldIssueSessionAndConsumeCode()
    {
        var user = await RegisterAndLoginAsync();
        var codeResponse = await _client.PostAsJsonAsync("/api/auth/login-verification-code", new
        {
            email = user.User.Email
        });
        codeResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        var code = JsonDocument.Parse(await codeResponse.Content.ReadAsStringAsync())
            .RootElement.GetProperty("devCode").GetString();
        code.Should().NotBeNullOrWhiteSpace();

        var login = await _client.PostAsJsonAsync("/api/auth/login-with-code", new
        {
            email = user.User.Email,
            verificationCode = code
        });
        login.StatusCode.Should().Be(HttpStatusCode.OK);
        var session = JsonDocument.Parse(await login.Content.ReadAsStringAsync()).RootElement;
        session.GetProperty("token").GetString().Should().NotBeNullOrWhiteSpace();

        var reused = await _client.PostAsJsonAsync("/api/auth/login-with-code", new
        {
            email = user.User.Email,
            verificationCode = code
        });
        reused.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var unknown = await _client.PostAsJsonAsync("/api/auth/login-verification-code", new
        {
            email = $"missing-{Guid.NewGuid():N}@shiyuan.local"
        });
        unknown.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }
}
