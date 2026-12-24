using System.Collections.Concurrent;
using System.Security.Cryptography;
using System.Text;
using Microsoft.Extensions.Caching.Memory;
using Shiyuan.Api.Infrastructure;
using Microsoft.Extensions.Options;
using Shiyuan.Api.Platform.Cache;

namespace Shiyuan.Api.Platform.Verification;

public sealed record VerificationCodeIssueResult(
    bool Success,
    string? Error,
    int RetryAfterSeconds,
    string Code,
    int ExpiresInSeconds,
    int CooldownSeconds);

public sealed record VerificationCodeVerifyResult(
    bool Success,
    string? Error,
    int AttemptsRemaining);

public sealed class VerificationCodeService(
    ICacheService cache,
    IVerificationCodeSender sender,
    IOptions<VerificationCodeOptions> options,
    ILogger<VerificationCodeService> logger)
{
    private static readonly ConcurrentGateRegistry GateRegistry = new();

    public async Task<VerificationCodeIssueResult> IssueAsync(
        string purpose,
        string destination,
        CancellationToken cancellationToken = default,
        int? cooldownSeconds = null)
    {
        var normalizedPurpose = NormalizePurpose(purpose);
        var normalizedDestination = NormalizeDestination(destination);
        var key = BuildKey(normalizedPurpose, normalizedDestination);
        var gate = GateRegistry.Get(key);

        await gate.WaitAsync(cancellationToken);
        try
        {
            var now = DateTimeOffset.UtcNow;
            var effectiveCooldown = Math.Max(0, cooldownSeconds ?? options.Value.CooldownSeconds);
            if (cache.TryGet<VerificationState>(key, out var existing))
            {
                var retryAfter = existing.LastSentAt.AddSeconds(effectiveCooldown) - now;
                if (retryAfter > TimeSpan.Zero)
                {
                    return new VerificationCodeIssueResult(
                        false,
                        "验证码发送过于频繁，请稍后再试",
                        (int)Math.Ceiling(retryAfter.TotalSeconds),
                        string.Empty,
                        0,
                        effectiveCooldown);
                }
            }

            var code = RandomNumberGenerator.GetInt32(100000, 1000000).ToString();
            var state = new VerificationState
            {
                CodeHash = Hash(code),
                ExpiresAt = now.AddMinutes(options.Value.CodeTtlMinutes),
                LastSentAt = now,
                Attempts = 0
            };

            cache.Set(key, state, TimeSpan.FromMinutes(options.Value.CodeTtlMinutes));

            try
            {
                await sender.SendAsync(normalizedDestination, code, normalizedPurpose, cancellationToken);
            }
            catch (VerificationEmailUnavailableException exception)
            {
                cache.Remove(key);
                logger.LogWarning("Verification email unavailable for {Destination}: {Message}", normalizedDestination, exception.Message);
                return new VerificationCodeIssueResult(false, exception.Message, 0, string.Empty, 0, 0);
            }
            catch (Exception exception)
            {
                cache.Remove(key);
                logger.LogError(exception, "Failed to send verification code to {Destination}", normalizedDestination);
                return new VerificationCodeIssueResult(false, "验证码发送失败，请稍后重试", 0, string.Empty, 0, 0);
            }

            return new VerificationCodeIssueResult(
                true,
                null,
                0,
                code,
                options.Value.CodeTtlMinutes * 60,
                effectiveCooldown);
        }
        finally
        {
            gate.Release();
        }
    }

    public async Task<VerificationCodeVerifyResult> VerifyAsync(
        string purpose,
        string destination,
        string? code,
        CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(code) || code.Trim().Length != 6)
        {
            return new VerificationCodeVerifyResult(false, "请输入 6 位验证码", 0);
        }

        var normalizedPurpose = NormalizePurpose(purpose);
        var normalizedDestination = NormalizeDestination(destination);
        var key = BuildKey(normalizedPurpose, normalizedDestination);
        var gate = GateRegistry.Get(key);

        await gate.WaitAsync(cancellationToken);
        try
        {
            if (!cache.TryGet<VerificationState>(key, out var state))
            {
                return new VerificationCodeVerifyResult(false, "验证码已过期，请重新获取", 0);
            }

            var now = DateTimeOffset.UtcNow;
            if (state.ExpiresAt <= now)
            {
                cache.Remove(key);
                return new VerificationCodeVerifyResult(false, "验证码已过期，请重新获取", 0);
            }

            if (state.Attempts >= options.Value.MaxAttempts)
            {
                cache.Remove(key);
                return new VerificationCodeVerifyResult(false, "验证码尝试次数过多，请重新获取", 0);
            }

            if (FixedTimeEquals(state.CodeHash, Hash(code.Trim())))
            {
                cache.Remove(key);
                return new VerificationCodeVerifyResult(true, null, options.Value.MaxAttempts);
            }

            state.Attempts++;
            var remaining = Math.Max(0, options.Value.MaxAttempts - state.Attempts);
            if (remaining == 0)
            {
                cache.Remove(key);
                return new VerificationCodeVerifyResult(false, "验证码错误次数过多，请重新获取", 0);
            }

            var ttl = state.ExpiresAt - now;
            if (ttl > TimeSpan.Zero)
            {
                cache.Set(key, state, ttl);
            }

            return new VerificationCodeVerifyResult(false, "验证码错误", remaining);
        }
        finally
        {
            gate.Release();
        }
    }

    private static string BuildKey(string purpose, string destination) => $"verification:{purpose}:{destination}";

    private static string NormalizePurpose(string? purpose)
    {
        var normalized = string.IsNullOrWhiteSpace(purpose) ? "register" : purpose.Trim().ToLowerInvariant();
        return normalized.Length > 32 ? normalized[..32] : normalized;
    }

    private static string NormalizeDestination(string destination)
    {
        var normalized = destination.Trim().ToLowerInvariant();
        return normalized.Length > InputLimits.Email ? normalized[..InputLimits.Email] : normalized;
    }

    private static string Hash(string value) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(value)));

    private static bool FixedTimeEquals(string left, string right)
        => CryptographicOperations.FixedTimeEquals(
            Encoding.UTF8.GetBytes(left),
            Encoding.UTF8.GetBytes(right));

    private sealed class VerificationState
    {
        public string CodeHash { get; set; } = string.Empty;
        public DateTimeOffset ExpiresAt { get; set; }
        public DateTimeOffset LastSentAt { get; set; }
        public int Attempts { get; set; }
    }
}
