using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.Configuration;

namespace Shiyuan.Api.Platform.Storage;

/// <summary>
/// Development/default storage provider. Production can switch to S3/MinIO
/// by registering another <see cref="IStorageService"/> implementation.
/// </summary>
public sealed class LocalStorageService : IStorageService
{
    private readonly string _root;
    private readonly string _publicBaseUrl;

    public LocalStorageService(IConfiguration configuration, IWebHostEnvironment environment)
    {
        var configuredRoot = configuration["Storage:LocalRoot"];
        _root = Path.GetFullPath(string.IsNullOrWhiteSpace(configuredRoot)
            ? Path.Combine(environment.ContentRootPath, "wwwroot", "uploads")
            : configuredRoot);
        _publicBaseUrl = (configuration["Storage:PublicBaseUrl"] ?? "/uploads").TrimEnd('/');
    }

    public async Task<StoredFile> SaveAsync(
        Stream content,
        string fileName,
        string contentType,
        string folder,
        CancellationToken cancellationToken = default)
    {
        var safeFolder = NormalizeFolder(folder);
        var extension = Path.GetExtension(fileName).ToLowerInvariant();
        if (extension.Length == 0 || extension.Length > 10)
        {
            extension = ".bin";
        }

        var key = $"{safeFolder}/{Guid.NewGuid():N}{extension}";
        var target = Path.Combine(_root, key.Replace('/', Path.DirectorySeparatorChar));
        var targetDirectory = Path.GetDirectoryName(target)
            ?? throw new InvalidOperationException("Storage path is invalid.");

        Directory.CreateDirectory(targetDirectory);
        await using (var output = new FileStream(target, FileMode.CreateNew, FileAccess.Write, FileShare.None))
        {
            await content.CopyToAsync(output, cancellationToken);
        }

        return new StoredFile(key, GetPublicUrl(key));
    }

    public Task<Stream?> OpenReadAsync(string url, CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(url)) return Task.FromResult<Stream?>(null);
        var path = url;
        if (Uri.TryCreate(url, UriKind.Absolute, out var absolute))
        {
            path = absolute.AbsolutePath;
        }
        var prefix = _publicBaseUrl.StartsWith("http", StringComparison.OrdinalIgnoreCase)
            ? new Uri(_publicBaseUrl).AbsolutePath
            : _publicBaseUrl;
        if (!path.StartsWith(prefix.TrimEnd('/') + "/", StringComparison.OrdinalIgnoreCase))
            return Task.FromResult<Stream?>(null);
        var key = path[(prefix.TrimEnd('/').Length + 1)..];
        var target = ResolveKey(key);
        return Task.FromResult<Stream?>(File.Exists(target) ? new FileStream(target, FileMode.Open, FileAccess.Read, FileShare.Read) : null);
    }

    public Task DeleteAsync(string key, CancellationToken cancellationToken = default)
    {
        var target = ResolveKey(key);
        if (File.Exists(target))
        {
            File.Delete(target);
        }

        return Task.CompletedTask;
    }

    public string GetPublicUrl(string key) => $"{_publicBaseUrl}/{key.TrimStart('/')}";

    private string ResolveKey(string key)
    {
        var target = Path.GetFullPath(Path.Combine(_root, key.Replace('/', Path.DirectorySeparatorChar)));
        if (!target.StartsWith(_root + Path.DirectorySeparatorChar, StringComparison.Ordinal))
        {
            throw new InvalidOperationException("Storage key escapes the storage root.");
        }

        return target;
    }

    private static string NormalizeFolder(string folder)
    {
        var parts = folder
            .Replace('\\', '/')
            .Split('/', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Where(part => part is not "." and not "..")
            .ToArray();
        return parts.Length == 0 ? "misc" : string.Join('/', parts);
    }
}
