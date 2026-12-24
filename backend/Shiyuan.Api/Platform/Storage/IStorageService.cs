namespace Shiyuan.Api.Platform.Storage;

public sealed record StoredFile(string Key, string Url);

public interface IStorageService
{
    Task<StoredFile> SaveAsync(
        Stream content,
        string fileName,
        string contentType,
        string folder,
        CancellationToken cancellationToken = default);

    Task DeleteAsync(string key, CancellationToken cancellationToken = default);

    Task<Stream?> OpenReadAsync(string url, CancellationToken cancellationToken = default);

    string GetPublicUrl(string key);
}
