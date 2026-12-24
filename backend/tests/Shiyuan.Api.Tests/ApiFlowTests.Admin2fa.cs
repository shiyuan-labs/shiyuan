using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task AdminLogin_ShouldAcceptEmailSecondFactorCode()
    {
        var email = "admin@shiyuan.local";
        var code = await RequestAdminCodeAsync(email);
        code.Should().NotBeNullOrWhiteSpace();
        code.Length.Should().Be(6);

        var wrong = await _client.PostAsJsonAsync("/api/auth/admin-login", new
        {
            email,
            password = "Admin123!",
            secondaryCode = "000000"
        });
        wrong.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await wrong.Content.ReadAsStringAsync()).Should().Contain("二次验证码");

        var accepted = await _client.PostAsJsonAsync("/api/auth/admin-login", new
        {
            email,
            password = "Admin123!",
            secondaryCode = code
        });
        accepted.StatusCode.Should().Be(HttpStatusCode.OK);

        var reused = await _client.PostAsJsonAsync("/api/auth/admin-login", new
        {
            email,
            password = "Admin123!",
            secondaryCode = code
        });
        reused.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var nonAdmin = await _client.PostAsJsonAsync("/api/auth/admin-verification-code", new
        {
            email = "demo@shiyuan.local"
        });
        nonAdmin.StatusCode.Should().Be(HttpStatusCode.OK);
        var nonAdminBody = JsonDocument.Parse(await nonAdmin.Content.ReadAsStringAsync()).RootElement;
        nonAdminBody.GetProperty("sent").GetBoolean().Should().BeTrue();
    }

    [Fact]
    public async Task AdminLogin_WithoutSecondFactor_ShouldReturnActionableError()
    {
        var email = "admin@shiyuan.local";
        var missing = await _client.PostAsJsonAsync("/api/auth/admin-login", new
        {
            email,
            password = "Admin123!"
        });
        missing.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var missingBody = JsonDocument.Parse(await missing.Content.ReadAsStringAsync()).RootElement;
        missingBody.GetProperty("message").GetString().Should().Contain("邮箱二次验证码");
        missingBody.GetProperty("requiresSecondaryCode").GetBoolean().Should().BeTrue();

        var code = await RequestAdminCodeAsync(email);
        var accepted = await _client.PostAsJsonAsync("/api/auth/admin-login", new
        {
            email,
            password = "Admin123!",
            secondaryCode = code
        });
        accepted.StatusCode.Should().Be(HttpStatusCode.OK);
    }


    [Fact]
    public async Task AdminLogin_ShouldAcceptEmailCodeWithoutPassword()
    {
        var email = "admin@shiyuan.local";
        var codeResponse = await _client.PostAsJsonAsync("/api/auth/login-verification-code", new { email });
        codeResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        var code = JsonDocument.Parse(await codeResponse.Content.ReadAsStringAsync())
            .RootElement.GetProperty("devCode").GetString();
        code.Should().NotBeNullOrWhiteSpace();

        var login = await _client.PostAsJsonAsync("/api/auth/login-with-code", new
        {
            email,
            verificationCode = code
        });
        login.StatusCode.Should().Be(HttpStatusCode.OK);
        var session = JsonDocument.Parse(await login.Content.ReadAsStringAsync()).RootElement;
        session.GetProperty("user").GetProperty("role").GetString().Should().Be("Admin");
    }
}
