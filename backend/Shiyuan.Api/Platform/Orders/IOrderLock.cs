namespace Shiyuan.Api.Platform.Orders;

/// <summary>
/// Serializes order/payment operations for a logical key (normally a user).
/// This is the single-instance guard; PostgreSQL conditional updates still
/// enforce correctness across API replicas.
/// </summary>
public interface IOrderLock
{
    Task<IAsyncDisposable> AcquireAsync(string key, CancellationToken cancellationToken = default);
}
