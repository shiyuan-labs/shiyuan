using System.Text.Json;
using Microsoft.Extensions.Caching.Distributed;
using Microsoft.Extensions.Caching.Memory;

namespace Shiyuan.Api.Platform.Cache;

/// <summary>
/// Redis-backed cache with an in-process fallback. Redis outages must not take
/// down catalog reads or payment-adjacent pages.
/// </summary>
public sealed class RedisCacheService(IDistributedCache distributed, IMemoryCache memory) : ICacheService
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public bool TryGet<T>(string key, out T value)
    {
        try
        {
            var bytes = distributed.Get(key);
            if (bytes is { Length: > 0 })
            {
                var decoded = JsonSerializer.Deserialize<T>(bytes, JsonOptions);
                if (decoded is not null)
                {
                    value = decoded;
                    return true;
                }
            }
        }
        catch
        {
            // Fall through to the local cache.
        }

        if (memory.TryGetValue(key, out var local) && local is T typed)
        {
            value = typed;
            return true;
        }

        value = default!;
        return false;
    }

    public void Set<T>(string key, T value, TimeSpan ttl)
    {
        memory.Set(key, value, new MemoryCacheEntryOptions { AbsoluteExpirationRelativeToNow = ttl });
        try
        {
            distributed.Set(
                key,
                JsonSerializer.SerializeToUtf8Bytes(value, JsonOptions),
                new DistributedCacheEntryOptions { AbsoluteExpirationRelativeToNow = ttl });
        }
        catch
        {
            // Local cache remains available.
        }
    }

    public void Remove(string key)
    {
        memory.Remove(key);
        try
        {
            distributed.Remove(key);
        }
        catch
        {
            // Ignore Redis outage; entries also have a TTL.
        }
    }

    public async Task<T> GetOrCreateAsync<T>(
        string key,
        Func<CancellationToken, Task<T>> factory,
        TimeSpan ttl,
        CancellationToken cancellationToken = default)
    {
        if (TryGet<T>(key, out var cached))
        {
            return cached;
        }

        var value = await factory(cancellationToken);
        Set(key, value, ttl);
        return value;
    }
}
