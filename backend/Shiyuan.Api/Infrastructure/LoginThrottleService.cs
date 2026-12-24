using StackExchange.Redis;

namespace Shiyuan.Api.Infrastructure;

/// <summary>
/// Short-window password-failure throttle keyed by email and by email+IP.
/// Redis provides atomic counters across API instances; when Redis is absent
/// or unavailable the service falls back to a process-local dictionary.
/// </summary>
public sealed class LoginThrottleService(
    IEnumerable<IConnectionMultiplexer> multiplexers,
    ILogger<LoginThrottleService> logger)
{
    private const int EmailFailureLimit = 8;
    private const int EmailIpFailureLimit = 5;
    private static readonly TimeSpan Window = TimeSpan.FromMinutes(15);

    private const string FailureScript = """
        local count = redis.call('INCR', KEYS[1])
        if count == 1 then
          redis.call('PEXPIRE', KEYS[1], ARGV[1])
        end
        if count >= tonumber(ARGV[2]) then
          redis.call('SET', KEYS[2], '1', 'PX', ARGV[1])
        end
        return count
        """;

    private readonly IConnectionMultiplexer? _redis = multiplexers.FirstOrDefault();
    private readonly object _gate = new();
    private readonly Dictionary<string, Entry> _memory = new(StringComparer.Ordinal);

    public async Task<(bool Blocked, int RetryAfterSeconds)> CheckAsync(string email, string ipAddress)
    {
        if (CheckMemory(email, ipAddress, out var memoryRetry))
        {
            return (true, memoryRetry);
        }

        if (_redis is null || !_redis.IsConnected)
        {
            return (false, 0);
        }

        try
        {
            var emailRetry = await RetryAfterAsync(BlockKey(EmailKey(email)));
            var emailIpRetry = await RetryAfterAsync(BlockKey(EmailIpKey(email, ipAddress)));
            var retry = Math.Max(emailRetry, emailIpRetry);
            return (retry > 0, retry);
        }
        catch (Exception exception)
        {
            logger.LogDebug(exception, "Redis login throttle check failed; using process-local fallback");
            return (false, 0);
        }
    }

    public async Task RecordFailureAsync(string email, string ipAddress)
    {
        RecordMemory(email, ipAddress);
        if (_redis is null || !_redis.IsConnected)
        {
            return;
        }

        try
        {
            var ttlMs = (long)Window.TotalMilliseconds;
            await _redis.GetDatabase().ScriptEvaluateAsync(
                FailureScript,
                [CountKey(EmailKey(email)), BlockKey(EmailKey(email))],
                [ttlMs, EmailFailureLimit]);
            await _redis.GetDatabase().ScriptEvaluateAsync(
                FailureScript,
                [CountKey(EmailIpKey(email, ipAddress)), BlockKey(EmailIpKey(email, ipAddress))],
                [ttlMs, EmailIpFailureLimit]);
        }
        catch (Exception exception)
        {
            logger.LogDebug(exception, "Redis login throttle write failed; process-local fallback remains active");
        }
    }

    public async Task ClearAsync(string email, string ipAddress)
    {
        ClearMemory(email, ipAddress);
        if (_redis is null || !_redis.IsConnected)
        {
            return;
        }

        try
        {
            var db = _redis.GetDatabase();
            await db.KeyDeleteAsync(
            [
                CountKey(EmailKey(email)),
                BlockKey(EmailKey(email)),
                CountKey(EmailIpKey(email, ipAddress)),
                BlockKey(EmailIpKey(email, ipAddress))
            ]);
        }
        catch (Exception exception)
        {
            logger.LogDebug(exception, "Redis login throttle clear failed; process-local fallback remains active");
        }
    }

    private async Task<int> RetryAfterAsync(RedisKey blockKey)
    {
        if (_redis is null) return 0;
        var db = _redis.GetDatabase();
        var exists = await db.KeyExistsAsync(blockKey);
        if (!exists) return 0;
        var ttl = await db.KeyTimeToLiveAsync(blockKey);
        return ttl.HasValue ? Math.Max(1, (int)Math.Ceiling(ttl.Value.TotalSeconds)) : 1;
    }

    private bool CheckMemory(string email, string ipAddress, out int retryAfterSeconds)
    {
        var now = DateTime.UtcNow;
        lock (_gate)
        {
            retryAfterSeconds = Math.Max(
                RemainingSeconds(EmailKey(email), now),
                RemainingSeconds(EmailIpKey(email, ipAddress), now));
            return retryAfterSeconds > 0;
        }
    }

    private void RecordMemory(string email, string ipAddress)
    {
        var now = DateTime.UtcNow;
        lock (_gate)
        {
            Increment(EmailKey(email), EmailFailureLimit, now);
            Increment(EmailIpKey(email, ipAddress), EmailIpFailureLimit, now);
            if (_memory.Count > 10_000)
            {
                foreach (var expired in _memory.Where(item => item.Value.ExpiresAt <= now).Select(item => item.Key).ToArray())
                {
                    _memory.Remove(expired);
                }
            }
        }
    }

    private void ClearMemory(string email, string ipAddress)
    {
        lock (_gate)
        {
            _memory.Remove(EmailKey(email));
            _memory.Remove(EmailIpKey(email, ipAddress));
        }
    }

    private int RemainingSeconds(string key, DateTime now)
    {
        if (!_memory.TryGetValue(key, out var entry) || entry.ExpiresAt <= now)
        {
            return 0;
        }
        return entry.Count >= entry.Limit
            ? Math.Max(1, (int)Math.Ceiling((entry.ExpiresAt - now).TotalSeconds))
            : 0;
    }

    private void Increment(string key, int limit, DateTime now)
    {
        if (!_memory.TryGetValue(key, out var entry) || entry.ExpiresAt <= now)
        {
            _memory[key] = new Entry(1, now.Add(Window), limit);
            return;
        }

        entry.Count += 1;
        _memory[key] = entry;
    }

    private static string EmailKey(string email) => $"email:{email}";
    private static string EmailIpKey(string email, string ipAddress) => $"email-ip:{email}:{ipAddress}";
    private static RedisKey CountKey(string key) => new($"shiyuan:login:count:{key}");
    private static RedisKey BlockKey(string key) => new($"shiyuan:login:block:{key}");

    private sealed class Entry(int count, DateTime expiresAt, int limit)
    {
        public int Count { get; set; } = count;
        public DateTime ExpiresAt { get; } = expiresAt;
        public int Limit { get; } = limit;
    }
}
