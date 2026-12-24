using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using FluentAssertions;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using Microsoft.IdentityModel.Tokens;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Infrastructure;

namespace Shiyuan.Api.Tests;

public sealed class JwtKeyRingTests
{
    private const string NewKey = "new-primary-key-0123456789-abcdefghijklmnop";
    private const string OldKey = "old-verify-only-key-0123456789-abcdefghij";

    [Fact]
    public void JsonRing_ShouldUseActiveKeyForSigningAndKeepOldKeyForVerification()
    {
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Jwt:KeysJson"] = $$"""
                    {
                      "keys": [
                        { "kid": "2026-11", "key": "{{NewKey}}", "active": true },
                        { "kid": "2026-10", "key": "{{OldKey}}", "active": false }
                      ]
                    }
                    """
            })
            .Build();

        var ring = JwtKeyRing.FromConfiguration(configuration, new TestHostEnvironment());
        ring.Primary.Kid.Should().Be("2026-11");
        ring.Keys.Should().HaveCount(2);

        var user = new User { Id = 42, Name = "测试", Email = "user@example.com", Role = UserRole.User };
        var token = new JwtTokenService(ring).CreateToken(user);
        var parsed = new JwtSecurityTokenHandler().ReadJwtToken(token);
        parsed.Header.Kid.Should().Be("2026-11");

        var oldToken = new JwtSecurityTokenHandler().WriteToken(new JwtSecurityToken(
            claims:
            [
                new Claim(ClaimTypes.NameIdentifier, "42"),
                new Claim(JwtRegisteredClaimNames.Sub, "42"),
                new Claim(ClaimTypes.Email, "user@example.com"),
                new Claim(ClaimTypes.Role, "User")
            ],
            expires: DateTime.UtcNow.AddMinutes(5),
            signingCredentials: new SigningCredentials(
                new SymmetricSecurityKey(Encoding.UTF8.GetBytes(OldKey)) { KeyId = "2026-10" },
                SecurityAlgorithms.HmacSha256)));

        var principal = new JwtSecurityTokenHandler().ValidateToken(oldToken, new TokenValidationParameters
        {
            ValidateIssuer = false,
            ValidateAudience = false,
            ValidateIssuerSigningKey = true,
            IssuerSigningKeys = ring.SecurityKeys,
            TryAllIssuerSigningKeys = true,
            ValidAlgorithms = [SecurityAlgorithms.HmacSha256],
            ClockSkew = TimeSpan.Zero
        }, out _);
        principal.FindFirstValue(ClaimTypes.NameIdentifier).Should().Be("42");
    }

    [Fact]
    public void LegacyKey_ShouldStillBeAccepted()
    {
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Jwt:Key"] = "legacy-test-key-0123456789-abcdefghijkl"
            })
            .Build();
        var ring = JwtKeyRing.FromConfiguration(configuration, new TestHostEnvironment());
        ring.Primary.Kid.Should().Be("legacy");
        ring.Keys.Should().ContainSingle();
    }

    [Fact]
    public void ShortKey_ShouldBeRejected()
    {
        var action = () => JwtKeyRing.FromConfiguration(
            new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Jwt:Key"] = "too-short"
            }).Build(),
            new TestHostEnvironment());
        action.Should().Throw<InvalidOperationException>().WithMessage("*at least 32 bytes*");
    }

    private sealed class TestHostEnvironment : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = Environments.Production;
        public string ApplicationName { get; set; } = "Shiyuan.Api.Tests";
        public string ContentRootPath { get; set; } = "/tmp";
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }
}
