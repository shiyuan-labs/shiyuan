namespace Shiyuan.Api.Platform.Cache;

public interface ICacheService
{
    bool TryGet<T>(string key, out T value);

    void Set<T>(string key, T value, TimeSpan ttl);

    void Remove(string key);

    Task<T> GetOrCreateAsync<T>(
        string key,
        Func<CancellationToken, Task<T>> factory,
        TimeSpan ttl,
        CancellationToken cancellationToken = default);
}
