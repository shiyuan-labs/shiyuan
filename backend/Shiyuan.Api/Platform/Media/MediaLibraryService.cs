using Microsoft.Extensions.Configuration;
using Shiyuan.Api.Platform.Media;
using System.Text;

namespace Shiyuan.Api.Platform.Media;

public sealed class MediaLibraryException(string message) : Exception(message);

public sealed record MediaLibraryEntry(
    string Name,
    string Path,
    string Type,
    long Size,
    DateTime ModifiedAt,
    string? Url);

public sealed record MediaLibraryListing(
    string Path,
    string? Parent,
    IReadOnlyList<MediaLibraryEntry> Entries,
    int Total);

public sealed record MediaLibraryFile(
    string Name,
    string Path,
    string Url,
    long Size,
    string ContentType);

/// <summary>
/// Filesystem-backed media library with strict root confinement.
/// Only images and videos are exposed; symlinks and traversal paths are rejected.
/// </summary>
public sealed class MediaLibraryService
{
    public const long MaxImageBytes = 20L * 1024 * 1024;
    public const long MaxVideoBytes = 100L * 1024 * 1024;
    private const int MaxEntries = 2000;
    private const int MaxPathLength = 500;
    private const int MaxSegmentLength = 120;

    private static readonly HashSet<string> ImageExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".jpg", ".jpeg", ".png", ".webp"
    };

    private static readonly HashSet<string> VideoExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".mp4", ".webm", ".ogg"
    };

    private static readonly HashSet<char> ForbiddenNameChars = new()
    {
        '<', '>', ':', '"', '/', '\\', '|', '?', '*'
    };

    private readonly string _root;
    private readonly string _publicBaseUrl;
    private readonly ImageProcessingService _images;

    public MediaLibraryService(IConfiguration configuration, IWebHostEnvironment environment, ImageProcessingService images)
    {
        _images = images;
        var configuredRoot = configuration["MediaLibrary:Root"];
        _root = Path.GetFullPath(string.IsNullOrWhiteSpace(configuredRoot)
            ? Path.Combine(environment.ContentRootPath, "media-library")
            : configuredRoot);
        _publicBaseUrl = (configuration["MediaLibrary:PublicBaseUrl"] ?? "/media-library").TrimEnd('/');

        if (File.Exists(_root))
        {
            throw new InvalidOperationException("MediaLibrary:Root must be a directory.");
        }
        Directory.CreateDirectory(_root);
        if (new DirectoryInfo(_root).LinkTarget is not null)
        {
            throw new InvalidOperationException("MediaLibrary:Root cannot be a symbolic link.");
        }
    }

    public string Root => _root;

    public MediaLibraryListing List(string? relativePath)
    {
        var normalized = NormalizeRelative(relativePath);
        var full = ResolveDirectory(normalized);
        var directory = new DirectoryInfo(full);
        if (!directory.Exists)
        {
            throw new MediaLibraryException("文件夹不存在");
        }

        var entries = new List<MediaLibraryEntry>();
        try
        {
            foreach (var item in directory.EnumerateFileSystemInfos())
            {
                if (entries.Count >= MaxEntries) break;
                if (item.Name.StartsWith('.')) continue;
                if (IsSymbolicLink(item)) continue;

                if (item is DirectoryInfo childDirectory)
                {
                    entries.Add(new MediaLibraryEntry(
                        childDirectory.Name,
                        CombineRelative(normalized, childDirectory.Name),
                        "folder",
                        0,
                        childDirectory.LastWriteTimeUtc,
                        null));
                    continue;
                }

                if (item is not FileInfo file) continue;
                var type = FileType(file.Extension);
                if (type is null) continue;
                var childPath = CombineRelative(normalized, file.Name);
                entries.Add(new MediaLibraryEntry(
                    file.Name,
                    childPath,
                    type,
                    file.Length,
                    file.LastWriteTimeUtc,
                    GetPublicUrl(childPath)));
            }
        }
        catch (UnauthorizedAccessException)
        {
            throw new MediaLibraryException("没有权限读取该文件夹");
        }
        catch (IOException)
        {
            throw new MediaLibraryException("读取文件夹失败，请稍后重试");
        }

        entries.Sort((left, right) =>
        {
            if (left.Type == "folder" && right.Type != "folder") return -1;
            if (left.Type != "folder" && right.Type == "folder") return 1;
            return StringComparer.OrdinalIgnoreCase.Compare(left.Name, right.Name);
        });

        var parent = normalized.Contains('/')
            ? normalized[..normalized.LastIndexOf('/')]
            : normalized.Length > 0 ? string.Empty : null;

        return new MediaLibraryListing(normalized, parent, entries, entries.Count);
    }

    public MediaLibraryEntry CreateFolder(string? relativePath, string? name)
    {
        var normalized = NormalizeRelative(relativePath);
        var parent = ResolveDirectory(normalized);
        var safeName = NormalizeFolderName(name);
        var childPath = CombineRelative(normalized, safeName);
        var target = ResolvePath(childPath);
        if (Directory.Exists(target) || File.Exists(target))
        {
            throw new MediaLibraryException("同名文件或文件夹已存在");
        }

        try
        {
            Directory.CreateDirectory(target);
        }
        catch (UnauthorizedAccessException)
        {
            throw new MediaLibraryException("没有权限创建文件夹");
        }
        catch (IOException)
        {
            throw new MediaLibraryException("创建文件夹失败，请稍后重试");
        }

        return new MediaLibraryEntry(safeName, childPath, "folder", 0, DateTime.UtcNow, null);
    }

    public async Task<MediaLibraryFile> SaveAsync(
        string? relativePath,
        string? originalFileName,
        Stream content,
        long length,
        CancellationToken cancellationToken = default)
    {
        var normalized = NormalizeRelative(relativePath);
        var directory = ResolveDirectory(normalized);
        if (!Directory.Exists(directory))
        {
            throw new MediaLibraryException("目标文件夹不存在");
        }

        var safeName = NormalizeName(Path.GetFileName((originalFileName ?? string.Empty).Replace('\\', '/')));
        var extension = Path.GetExtension(safeName).ToLowerInvariant();
        var type = FileType(extension);
        if (type is null)
        {
            throw new MediaLibraryException("仅支持 JPG、PNG、WebP 图片和 MP4、WebM、OGG 视频");
        }

        var maxBytes = type == "image" ? MaxImageBytes : MaxVideoBytes;
        if (length <= 0)
        {
            throw new MediaLibraryException("文件内容为空");
        }
        if (length > maxBytes)
        {
            throw new MediaLibraryException(type == "image" ? "图片不能超过 20MB" : "视频不能超过 100MB");
        }

        var tempPath = Path.Combine(directory, $".upload-{Guid.NewGuid():N}.tmp");
        ProcessedImageSet? processedImage = null;
        var outputExtension = extension;
        var outputContentType = ContentTypeFor(extension);
        try
        {
            await using (var output = new FileStream(tempPath, FileMode.CreateNew, FileAccess.Write, FileShare.None))
            {
                var buffer = new byte[81920];
                long written = 0;
                int read;
                while ((read = await content.ReadAsync(buffer, cancellationToken)) > 0)
                {
                    written += read;
                    if (written > maxBytes)
                    {
                        throw new MediaLibraryException(type == "image" ? "图片不能超过 20MB" : "视频不能超过 100MB");
                    }
                    await output.WriteAsync(buffer.AsMemory(0, read), cancellationToken);
                }
            }

            if (type == "image")
            {
                try
                {
                    await using var validation = new FileStream(tempPath, FileMode.Open, FileAccess.Read, FileShare.Read);
                    processedImage = await _images.ProcessAssetAsync(validation, ImagePurpose.MediaLibrary, cancellationToken);
                    outputExtension = processedImage.Main.Extension;
                    outputContentType = processedImage.Main.ContentType;
                }
                catch (Exception exception) when (exception is not OperationCanceledException)
                {
                    throw new MediaLibraryException("图片无法解析或格式不受支持，请更换 JPG/PNG/WebP 图片");
                }
            }
            else
            {
                await using var validation = new FileStream(tempPath, FileMode.Open, FileAccess.Read, FileShare.Read);
                var header = new byte[12];
                var read = await validation.ReadAsync(header, cancellationToken);
                if (!MatchesVideoSignature(header, read, extension))
                {
                    throw new MediaLibraryException("视频文件内容与扩展名不匹配");
                }
            }

            var baseName = Path.GetFileNameWithoutExtension(safeName);
            if (string.IsNullOrWhiteSpace(baseName)) baseName = "file";
            for (var index = 0; index < 1000; index++)
            {
                var candidateName = index == 0 ? $"{baseName}{outputExtension}" : $"{baseName}-{index}{outputExtension}";
                var candidatePath = Path.Combine(directory, candidateName);
                try
                {
                    if (processedImage is not null)
                    {
                        await using var output = new FileStream(candidatePath, FileMode.CreateNew, FileAccess.Write, FileShare.None);
                        await output.WriteAsync(processedImage.Main.Data, cancellationToken);
                    }
                    else
                    {
                        File.Move(tempPath, candidatePath);
                    }

                    var childPath = CombineRelative(normalized, candidateName);
                    return new MediaLibraryFile(
                        candidateName,
                        childPath,
                        GetPublicUrl(childPath),
                        new FileInfo(candidatePath).Length,
                        outputContentType);
                }
                catch (IOException)
                {
                    try
                    {
                        if (processedImage is not null && File.Exists(candidatePath)) File.Delete(candidatePath);
                    }
                    catch
                    {
                        // Best-effort cleanup.
                    }
                }
            }

            throw new MediaLibraryException("无法生成可用的文件名");
        }
        catch
        {
            try
            {
                if (File.Exists(tempPath)) File.Delete(tempPath);
            }
            catch
            {
                // Ignore cleanup failures.
            }
            throw;
        }
        finally
        {
            // Ensure a failed validation never leaves a temp file behind.
            try
            {
                if (File.Exists(tempPath)) File.Delete(tempPath);
            }
            catch
            {
                // Ignore cleanup failures.
            }
        }
    }

    public void Delete(string? relativePath)
    {
        var normalized = NormalizeRelative(relativePath);
        if (normalized.Length == 0)
        {
            throw new MediaLibraryException("不能删除素材库根目录");
        }

        var full = ResolvePath(normalized);
        if (Directory.Exists(full))
        {
            if (IsSymbolicLink(new DirectoryInfo(full)))
            {
                throw new MediaLibraryException("不能操作符号链接");
            }
            try
            {
                if (new DirectoryInfo(full).EnumerateFileSystemInfos().Any())
                {
                    throw new MediaLibraryException("文件夹不为空，请先删除里面的文件");
                }
                Directory.Delete(full);
            }
            catch (UnauthorizedAccessException)
            {
                throw new MediaLibraryException("没有权限删除该文件夹");
            }
            catch (IOException)
            {
                throw new MediaLibraryException("删除文件夹失败，请稍后重试");
            }
            return;
        }

        if (File.Exists(full))
        {
            if (IsSymbolicLink(new FileInfo(full)))
            {
                throw new MediaLibraryException("不能操作符号链接");
            }
            try
            {
                File.Delete(full);
            }
            catch (UnauthorizedAccessException)
            {
                throw new MediaLibraryException("没有权限删除该文件");
            }
            catch (IOException)
            {
                throw new MediaLibraryException("删除文件失败，请稍后重试");
            }
            return;
        }

        throw new MediaLibraryException("文件或文件夹不存在");
    }

    private string NormalizeRelative(string? relativePath)
    {
        var raw = (relativePath ?? string.Empty).Replace('\\', '/').Trim();
        raw = raw.Trim('/');
        if (raw.Length == 0) return string.Empty;
        if (raw.Length > MaxPathLength || raw.Any(char.IsControl))
        {
            throw new MediaLibraryException("路径无效");
        }

        var segments = raw.Split('/', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
        if (segments.Length == 0 || segments.Length > 20)
        {
            throw new MediaLibraryException("路径层级无效");
        }

        foreach (var segment in segments)
        {
            if (segment is "." or ".." || segment.Length > MaxSegmentLength)
            {
                throw new MediaLibraryException("路径包含非法目录");
            }
            if (segment.EndsWith('.') || segment.EndsWith(' ') || segment.Any(ch => ForbiddenNameChars.Contains(ch) || char.IsControl(ch)))
            {
                throw new MediaLibraryException("路径包含非法字符");
            }
        }

        return string.Join('/', segments);
    }

    private string ResolveDirectory(string normalized)
    {
        var full = ResolvePath(normalized);
        if (!Directory.Exists(full))
        {
            throw new MediaLibraryException("文件夹不存在");
        }
        return full;
    }

    private string ResolvePath(string normalized)
    {
        var root = _root.TrimEnd(Path.DirectorySeparatorChar);
        var full = Path.GetFullPath(normalized.Length == 0
            ? root
            : Path.Combine(root, normalized.Replace('/', Path.DirectorySeparatorChar)));
        if (full != root && !full.StartsWith(root + Path.DirectorySeparatorChar, StringComparison.Ordinal))
        {
            throw new MediaLibraryException("路径超出素材库范围");
        }

        // Reject symbolic links in any existing path segment so a link cannot
        // escape the media root after validation.
        var current = root;
        if (normalized.Length > 0)
        {
            foreach (var segment in normalized.Split('/'))
            {
                current = Path.Combine(current, segment);
                FileSystemInfo info = Directory.Exists(current)
                    ? new DirectoryInfo(current)
                    : new FileInfo(current);
                if (info.Exists && IsSymbolicLink(info))
                {
                    throw new MediaLibraryException("不能操作符号链接");
                }
            }
        }

        return full;
    }

    private static bool IsSymbolicLink(FileSystemInfo info)
    {
        try
        {
            return (info.Attributes & FileAttributes.ReparsePoint) != 0 || info.LinkTarget is not null;
        }
        catch
        {
            return true;
        }
    }

    private static string NormalizeFolderName(string? name)
    {
        var value = (name ?? string.Empty).Trim();
        if (value.Contains('/') || value.Contains('\\'))
        {
            throw new MediaLibraryException("文件夹名称不能包含路径分隔符");
        }
        return NormalizeName(value);
    }

    private static string NormalizeName(string? name)
    {
        var value = (name ?? string.Empty).Trim();
        value = value.Replace('\\', '/');
        value = value[(value.LastIndexOf('/') + 1)..].Trim();
        var builder = new StringBuilder(value.Length);
        foreach (var ch in value)
        {
            if (char.IsControl(ch) || ForbiddenNameChars.Contains(ch)) continue;
            builder.Append(ch);
        }
        var safe = builder.ToString().Trim().TrimEnd('.');
        if (safe.Length == 0 || safe is "." or "..")
        {
            throw new MediaLibraryException("名称不能为空");
        }
        if (safe.Length > MaxSegmentLength)
        {
            throw new MediaLibraryException($"名称不能超过 {MaxSegmentLength} 个字符");
        }
        return safe;
    }

    private static string CombineRelative(string parent, string name)
        => parent.Length == 0 ? name : $"{parent}/{name}";

    private string GetPublicUrl(string relativePath)
        => _publicBaseUrl + "/" + string.Join('/', relativePath.Split('/').Select(Uri.EscapeDataString));

    private static string? FileType(string? extension)
    {
        var ext = (extension ?? string.Empty).ToLowerInvariant();
        if (ImageExtensions.Contains(ext)) return "image";
        if (VideoExtensions.Contains(ext)) return "video";
        return null;
    }

    private static string ContentTypeFor(string extension) => extension.ToLowerInvariant() switch
    {
        ".jpg" or ".jpeg" => "image/jpeg",
        ".png" => "image/png",
        ".webp" => "image/webp",
        ".mp4" => "video/mp4",
        ".webm" => "video/webm",
        ".ogg" => "video/ogg",
        _ => "application/octet-stream"
    };

    private static bool MatchesVideoSignature(byte[] header, int length, string extension)
    {
        if (length < 4) return false;
        return extension switch
        {
            ".mp4" => length >= 12
                && header[4] == (byte)'f' && header[5] == (byte)'t'
                && header[6] == (byte)'y' && header[7] == (byte)'p',
            ".webm" => header[0] == 0x1A && header[1] == 0x45 && header[2] == 0xDF && header[3] == 0xA3,
            ".ogg" => header[0] == (byte)'O' && header[1] == (byte)'g' && header[2] == (byte)'g' && header[3] == (byte)'S',
            _ => false
        };
    }
}
