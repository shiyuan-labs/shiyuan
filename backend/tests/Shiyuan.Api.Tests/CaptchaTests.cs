using FluentAssertions;
using Microsoft.Extensions.Caching.Memory;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;
using Shiyuan.Api.Platform.Cache;
using Shiyuan.Api.Platform.Security;

namespace Shiyuan.Api.Tests;

public sealed class CaptchaTests
{
    [Fact]
    public void SliderChallenge_ShouldVerifyOnceAndBindToAccount()
    {
        var (service, cache) = CreateService("slider");
        var challenge = service.CreateChallenge("register", "User@Example.com", "203.0.113.9");
        challenge.Should().NotBeNull();
        challenge!.Mode.Should().Be("slider");
        challenge.Background.Should().StartWith("data:image/png;base64,");
        challenge.Piece.Should().StartWith("data:image/png;base64,");

        cache.TryGet<CaptchaChallengeState>($"captcha:challenge:{challenge.ChallengeId}", out var state).Should().BeTrue();
        service.VerifyAndConsume(challenge.ChallengeId, state!.Answer, "register", "user@example.com", "203.0.113.9", out var error)
            .Should().BeTrue(error);
        service.VerifyAndConsume(challenge.ChallengeId, state.Answer, "register", "user@example.com", "203.0.113.9", out _)
            .Should().BeFalse();

        var other = service.CreateChallenge("register", "user@example.com", "203.0.113.9");
        cache.TryGet<CaptchaChallengeState>($"captcha:challenge:{other!.ChallengeId}", out var otherState).Should().BeTrue();
        service.VerifyAndConsume(other.ChallengeId, otherState!.Answer, "register", "other@example.com", "203.0.113.9", out error)
            .Should().BeFalse();
        error.Should().Contain("不匹配");
    }

    [Fact]
    public void ImageChallenge_ShouldAcceptTextCodeIgnoringCase()
    {
        var (service, cache) = CreateService("image");
        var challenge = service.CreateChallenge("login", "user@example.com", "127.0.0.1");
        challenge!.Mode.Should().Be("image");
        challenge.Image.Should().StartWith("data:image/png;base64,");
        cache.TryGet<CaptchaChallengeState>($"captcha:challenge:{challenge.ChallengeId}", out var state).Should().BeTrue();

        service.VerifyAndConsume(challenge.ChallengeId, state!.Answer.ToLowerInvariant(), "login", "user@example.com", "127.0.0.1", out var error)
            .Should().BeTrue(error);
    }

    [Fact]
    public void FailureRequirement_ShouldPersistUntilCleared()
    {
        var (service, _) = CreateService("slider");
        service.IsRequired("login", "user@example.com", "198.51.100.2").Should().BeFalse();
        service.MarkRequired("login", "user@example.com", "198.51.100.2");
        service.IsRequired("login", "other@example.com", "198.51.100.2").Should().BeFalse();
        service.IsRequired("login", "user@example.com", "203.0.113.2").Should().BeFalse();
        service.IsRequired("login", "USER@example.com", "198.51.100.2").Should().BeTrue();
        service.ClearRequired("login", "user@example.com", "198.51.100.2");
        service.IsRequired("login", "user@example.com", "198.51.100.2").Should().BeFalse();
    }

    private static (CaptchaService Service, ICacheService Cache) CreateService(string mode)
    {
        var cache = new MemoryCacheService(new MemoryCache(new MemoryCacheOptions()));
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Captcha:Enabled"] = "true",
                ["Captcha:Mode"] = mode
            })
            .Build();
        return (new CaptchaService(cache, configuration, NullLogger<CaptchaService>.Instance), cache);
    }
}
