using System.Collections.Concurrent;

namespace Shiyuan.Api.Infrastructure;

/// <summary>
/// A bounded registry of per-key semaphores. Verification destinations and
/// relay provider names are caller-influenced, so an unbounded static map
/// would retain one semaphore per distinct string for the process lifetime.
/// Idle, uncontended entries are pruned once the registry grows large.
/// </summary>
public sealed class ConcurrentGateRegistry
{
    private const int PruneThreshold = 10_000;
    private static readonly TimeSpan IdleTtl = TimeSpan.FromMinutes(30);

    private readonly ConcurrentDictionary<string, Entry> _entries = new(StringComparer.Ordinal);

    public SemaphoreSlim Get(string key)
    {
        if (_entries.Count >= PruneThreshold)
        {
            Prune();
        }

        var entry = _entries.GetOrAdd(key, _ => new Entry());
        entry.LastUsedUtc = DateTime.UtcNow;
        return entry.Gate;
    }

    private void Prune()
    {
        var cutoff = DateTime.UtcNow - IdleTtl;
        foreach (var pair in _entries)
        {
            if (pair.Value.Gate.CurrentCount == 1 && pair.Value.LastUsedUtc < cutoff)
            {
                _entries.TryRemove(pair.Key, out _);
            }
        }
    }

    private sealed class Entry
    {
        public SemaphoreSlim Gate { get; } = new(1, 1);
        public DateTime LastUsedUtc { get; set; } = DateTime.UtcNow;
    }
}
