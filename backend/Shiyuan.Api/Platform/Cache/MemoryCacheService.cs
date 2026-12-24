using Microsoft.Extensions.Caching.Memory;

namespace Shiyuan.Api.Platform.Cache;

/// <summary>
/// Single-instance cache. Replace with a Redis-backed implementation when the
/// API runs more than one replica; callers only depend on ICacheService.
/// </summary>
public sealed class MemoryCacheService(IMemoryCache cache) : ICacheService
{
    public bool TryGet<T>(string key, out T value)
    {
        if (cache.TryGetValue(key, out var raw) && raw is T typed)
        {
            value = typed;
            return true;
        }

        value = default!;
        return false;
    }

    public void Set<T>(string key, T value, TimeSpan ttl)
    {
        cache.Set(key, value, new MemoryCacheEntryOptions
        {
            AbsoluteExpirationRelativeToNow = ttl
        });
    }

    public void Remove(string key) => cache.Remove(key);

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
