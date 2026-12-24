using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Shiyuan.Api.Data;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task ChangePassword_ShouldInvalidateExistingToken_AndRequireCurrentPassword()
    {
        var session = await RegisterAndLoginAsync();
        using var authClient = CreateAuthorizedClient(session.Token);

        var wrongCurrent = await authClient.PostAsJsonAsync("/api/account/change-password", new
        {
            currentPassword = "Wrong123!",
            newPassword = "Newpass123!"
        });
        wrongCurrent.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var shortPassword = await authClient.PostAsJsonAsync("/api/account/change-password", new
        {
            currentPassword = "Demo123!",
            newPassword = "short"
        });
        shortPassword.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var changed = await authClient.PostAsJsonAsync("/api/account/change-password", new
        {
            currentPassword = "Demo123!",
            newPassword = "Newpass123!"
        });
        changed.StatusCode.Should().Be(HttpStatusCode.OK);

        var oldToken = await authClient.GetAsync("/api/account/dashboard");
        oldToken.StatusCode.Should().Be(HttpStatusCode.Unauthorized);

        var oldPasswordLogin = await _client.PostAsJsonAsync("/api/auth/login", new
        {
            email = session.User.Email,
            password = "Demo123!"
        });
        oldPasswordLogin.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var newPasswordLogin = await _client.PostAsJsonAsync("/api/auth/login", new
        {
            email = session.User.Email,
            password = "Newpass123!"
        });
        newPasswordLogin.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task PasswordReset_ShouldConsumeCode_AndInvalidateExistingToken()
    {
        var session = await RegisterAndLoginAsync();
        using var authClient = CreateAuthorizedClient(session.Token);
        var email = session.User.Email;

        var codeResponse = await _client.PostAsJsonAsync("/api/auth/verification-code", new
        {
            email,
            purpose = "reset"
        });
        codeResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        var code = JsonDocument.Parse(await codeResponse.Content.ReadAsStringAsync())
            .RootElement.GetProperty("devCode").GetString();
        code.Should().NotBeNullOrWhiteSpace();

        var wrongCode = await _client.PostAsJsonAsync("/api/auth/password-reset/confirm", new
        {
            email,
            verificationCode = "000000",
            newPassword = "Reset123!"
        });
        wrongCode.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var reset = await _client.PostAsJsonAsync("/api/auth/password-reset/confirm", new
        {
            email,
            verificationCode = code,
            newPassword = "Reset123!"
        });
        reset.StatusCode.Should().Be(HttpStatusCode.OK);

        var oldToken = await authClient.GetAsync("/api/account/dashboard");
        oldToken.StatusCode.Should().Be(HttpStatusCode.Unauthorized);

        var reusedCode = await _client.PostAsJsonAsync("/api/auth/password-reset/confirm", new
        {
            email,
            verificationCode = code,
            newPassword = "Other123!"
        });
        reusedCode.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var oldPasswordLogin = await _client.PostAsJsonAsync("/api/auth/login", new
        {
            email,
            password = "Demo123!"
        });
        oldPasswordLogin.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var newPasswordLogin = await _client.PostAsJsonAsync("/api/auth/login", new
        {
            email,
            password = "Reset123!"
        });
        newPasswordLogin.StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task DeactivateAccount_ShouldRequireConfirmation_AndAnonymizeUser()
    {
        var session = await RegisterAndLoginAsync();
        using var authClient = CreateAuthorizedClient(session.Token);
        using (var scope = _factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var user = await db.Users.FindAsync(session.User.Id);
            user!.WalletBalance = 0;
            await db.SaveChangesAsync();
        }

        var wrongPassword = await authClient.PostAsJsonAsync("/api/account/deactivate", new
        {
            password = "Wrong123!",
            confirm = true
        });
        wrongPassword.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var missingConfirmation = await authClient.PostAsJsonAsync("/api/account/deactivate", new
        {
            password = "Demo123!",
            confirm = false
        });
        missingConfirmation.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var deactivated = await authClient.PostAsJsonAsync("/api/account/deactivate", new
        {
            password = "Demo123!",
            confirm = true
        });
        deactivated.StatusCode.Should().Be(HttpStatusCode.OK);

        var oldToken = await authClient.GetAsync("/api/account/dashboard");
        oldToken.StatusCode.Should().Be(HttpStatusCode.Unauthorized);

        var oldLogin = await _client.PostAsJsonAsync("/api/auth/login", new
        {
            email = session.User.Email,
            password = "Demo123!"
        });
        oldLogin.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        using var verifyScope = _factory.Services.CreateScope();
        var verifyDb = verifyScope.ServiceProvider.GetRequiredService<AppDbContext>();
        var stored = await verifyDb.Users.AsNoTracking().FirstAsync(x => x.Id == session.User.Id);
        stored.Email.Should().StartWith("deleted-");
        stored.Email.Should().EndWith("@deleted.invalid");
        stored.Name.Should().Be("已注销用户");
        stored.DisabledAt.Should().NotBeNull();
    }

    [Fact]
    public async Task Register_ShouldRejectShortPasswordAndMissingConsent()
    {
        var email = $"weak-{Guid.NewGuid():N}@shiyuan.local";
        var codeResponse = await _client.PostAsJsonAsync("/api/auth/verification-code", new
        {
            email,
            purpose = "register"
        });
        var code = JsonDocument.Parse(await codeResponse.Content.ReadAsStringAsync())
            .RootElement.GetProperty("devCode").GetString();

        var shortPassword = await _client.PostAsJsonAsync("/api/auth/register", new
        {
            name = "弱密码",
            email,
            password = "1234567",
            verificationCode = code,
            acceptedTerms = true
        });
        shortPassword.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var missingConsent = await _client.PostAsJsonAsync("/api/auth/register", new
        {
            name = "未同意协议",
            email,
            password = "Demo123!",
            verificationCode = code,
            acceptedTerms = false
        });
        missingConsent.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var valid = await _client.PostAsJsonAsync("/api/auth/register", new
        {
            name = "合规用户",
            email,
            password = "Demo123!",
            verificationCode = code,
            acceptedTerms = true
        });
        valid.StatusCode.Should().Be(HttpStatusCode.OK);
    }
}
