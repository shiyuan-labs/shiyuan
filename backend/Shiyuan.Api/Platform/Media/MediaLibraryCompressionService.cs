using System.Collections.Concurrent;

namespace Shiyuan.Api.Platform.Media;

public sealed record MediaCompressionRunResult(
    int Scanned,
    int Compressed,
    int Skipped,
    long SavedBytes,
    IReadOnlyList<string> Errors);

/// <summary>
/// Periodically scans the media library and recompresses oversized images.
/// It runs with a small concurrency limit and pauses between batches so normal
/// request traffic is not starved.
/// </summary>
public sealed class MediaLibraryCompressionService : BackgroundService
{
    private static readonly HashSet<string> ImageExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".jpg", ".jpeg", ".png", ".webp"
    };

    private readonly MediaLibraryService _library;
    private readonly ImageProcessingService _images;
    private readonly ILogger<MediaLibraryCompressionService> _logger;
    private readonly long _thresholdBytes;
    private readonly int _maxDimension;
    private readonly int _concurrency;
    private readonly int _batchSize;
    private readonly TimeSpan _batchDelay;
    private readonly TimeSpan _startupDelay;
    private readonly TimeSpan _interval;
    private readonly TimeSpan _skipRecent;
    private readonly bool _enabled;
    private readonly SemaphoreSlim _runGate = new(1, 1);

    public MediaLibraryCompressionService(
        MediaLibraryService library,
        ImageProcessingService images,
        IConfiguration configuration,
        ILogger<MediaLibraryCompressionService> logger)
    {
        _library = library;
        _images = images;
        _logger = logger;
        _enabled = configuration.GetValue("MediaLibrary:Compression:Enabled", true);
        _thresholdBytes = configuration.GetValue("MediaLibrary:Compression:ThresholdBytes", 300L * 1024L);
        _maxDimension = Math.Clamp(configuration.GetValue("MediaLibrary:Compression:MaxDimension", 1920), 640, 4096);
        _concurrency = Math.Clamp(configuration.GetValue("MediaLibrary:Compression:Concurrency", 1), 1, 3);
        _batchSize = Math.Clamp(configuration.GetValue("MediaLibrary:Compression:BatchSize", 10), 1, 100);
        _batchDelay = TimeSpan.FromMilliseconds(Math.Max(0, configuration.GetValue("MediaLibrary:Compression:BatchDelayMs", 1500)));
        _startupDelay = TimeSpan.FromSeconds(Math.Max(0, configuration.GetValue("MediaLibrary:Compression:StartupDelaySeconds", 90)));
        _interval = TimeSpan.FromHours(Math.Max(1, configuration.GetValue("MediaLibrary:Compression:IntervalHours", 24)));
        _skipRecent = TimeSpan.FromMinutes(Math.Max(0, configuration.GetValue("MediaLibrary:Compression:SkipRecentlyModifiedMinutes", 10)));
    }

    public bool IsRunning => _runGate.CurrentCount == 0;

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        if (!_enabled)
        {
            _logger.LogInformation("Media library auto-compression is disabled.");
            return;
        }

        try
        {
            await Task.Delay(_startupDelay, stoppingToken);
        }
        catch (OperationCanceledException)
        {
            return;
        }

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                var result = await RunOnceAsync(stoppingToken);
                _logger.LogInformation(
                    "Media library compression finished: scanned={Scanned}, compressed={Compressed}, skipped={Skipped}, saved={SavedBytes} bytes, errors={ErrorCount}",
                    result.Scanned, result.Compressed, result.Skipped, result.SavedBytes, result.Errors.Count);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                return;
            }
            catch (Exception exception)
            {
                _logger.LogError(exception, "Media library compression run failed.");
            }

            try
            {
                await Task.Delay(_interval, stoppingToken);
            }
            catch (OperationCanceledException)
            {
                return;
            }
        }
    }

    public async Task<MediaCompressionRunResult> RunOnceAsync(CancellationToken cancellationToken = default)
    {
        if (!_runGate.Wait(0))
        {
            return new MediaCompressionRunResult(0, 0, 0, 0, Array.Empty<string>());
        }

        try
        {
            var now = DateTime.UtcNow;
            var candidates = new List<FileInfo>();
            foreach (var path in Directory.EnumerateFiles(_library.Root, "*", SearchOption.AllDirectories))
            {
                cancellationToken.ThrowIfCancellationRequested();
                var extension = Path.GetExtension(path);
                if (!ImageExtensions.Contains(extension)) continue;
                if (Path.GetFileName(path).StartsWith('.')) continue;
                try
                {
                    var info = new FileInfo(path);
                    if (!info.Exists || info.Length <= _thresholdBytes) continue;
                    if (now - info.LastWriteTimeUtc < _skipRecent) continue;
                    if (info.LinkTarget is not null) continue;
                    candidates.Add(info);
                }
                catch (IOException)
                {
                    // File disappeared or is locked; skip it.
                }
            }

            var ordered = candidates.OrderByDescending(x => x.Length).ToList();
            var compressed = 0;
            var skipped = 0;
            long savedBytes = 0;
            var errors = new ConcurrentBag<string>();

            for (var offset = 0; offset < ordered.Count; offset += _batchSize)
            {
                cancellationToken.ThrowIfCancellationRequested();
                var batch = ordered.Skip(offset).Take(_batchSize).ToList();
                using var gate = new SemaphoreSlim(_concurrency, _concurrency);
                var tasks = batch.Select(async file =>
                {
                    await gate.WaitAsync(cancellationToken);
                    try
                    {
                        var result = await _images.CompressFileAsync(
                            file.FullName, _thresholdBytes, _maxDimension, cancellationToken);
                        if (result.Compressed)
                        {
                            Interlocked.Increment(ref compressed);
                            Interlocked.Add(ref savedBytes, result.OriginalBytes - result.CompressedBytes);
                            _logger.LogInformation(
                                "Compressed media file {Path}: {OriginalBytes} -> {CompressedBytes} bytes",
                                file.FullName, result.OriginalBytes, result.CompressedBytes);
                        }
                        else
                        {
                            Interlocked.Increment(ref skipped);
                        }
                    }
                    catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
                    {
                        throw;
                    }
                    catch (Exception exception)
                    {
                        errors.Add($"{file.FullName}: {exception.Message}");
                        _logger.LogWarning(exception, "Failed to compress media file {Path}", file.FullName);
                    }
                    finally
                    {
                        gate.Release();
                    }
                });
                await Task.WhenAll(tasks);
                if (offset + _batchSize < ordered.Count && _batchDelay > TimeSpan.Zero)
                {
                    await Task.Delay(_batchDelay, cancellationToken);
                }
            }

            return new MediaCompressionRunResult(
                ordered.Count, compressed, skipped, savedBytes, errors.ToArray());
        }
        finally
        {
            _runGate.Release();
        }
    }
}
