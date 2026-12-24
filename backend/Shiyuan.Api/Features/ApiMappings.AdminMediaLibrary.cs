using Shiyuan.Api.Contracts;
using Shiyuan.Api.Data;
using Shiyuan.Api.Platform.Media;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static void MapAdminMediaLibraryApi(RouteGroupBuilder admin)
    {
        admin.MapGet("/media-library", (string? path, MediaLibraryService library) =>
        {
            try
            {
                return Results.Ok(library.List(path));
            }
            catch (MediaLibraryException exception)
            {
                return Results.BadRequest(new { message = exception.Message });
            }
        });

        admin.MapPost("/media-library/folders", async (
            AdminCreateMediaFolderRequest request,
            HttpContext context,
            AppDbContext db,
            MediaLibraryService library) =>
        {
            try
            {
                var folder = library.CreateFolder(request.Path, request.Name);
                await WriteAuditLogAsync(db, context, "MediaLibraryFolderCreated", "MediaLibrary", folder.Path, $"创建素材文件夹：{folder.Path}");
                return Results.Ok(folder);
            }
            catch (MediaLibraryException exception)
            {
                return Results.BadRequest(new { message = exception.Message });
            }
        });

        admin.MapPost("/media-library/upload", async (
            HttpContext context,
            AppDbContext db,
            MediaLibraryService library) =>
        {
            if (!context.Request.HasFormContentType)
            {
                return Results.BadRequest(new { message = "请上传文件" });
            }

            var form = await context.Request.ReadFormAsync(context.RequestAborted);
            var file = form.Files.GetFile("file");
            if (file is null || file.Length == 0)
            {
                return Results.BadRequest(new { message = "请选择文件" });
            }

            try
            {
                await using var stream = file.OpenReadStream();
                var stored = await library.SaveAsync(
                    form["path"].ToString(),
                    file.FileName,
                    stream,
                    file.Length,
                    context.RequestAborted);
                await WriteAuditLogAsync(db, context, "MediaLibraryFileUploaded", "MediaLibrary", stored.Path, $"上传素材文件：{stored.Path}，{stored.Size / 1024}KB");
                return Results.Ok(stored);
            }
            catch (MediaLibraryException exception)
            {
                return Results.BadRequest(new { message = exception.Message });
            }
        });

        admin.MapDelete("/media-library", async (string? path, HttpContext context, AppDbContext db, MediaLibraryService library) =>
        {
            try
            {
                library.Delete(path);
                await WriteAuditLogAsync(db, context, "MediaLibraryEntryDeleted", "MediaLibrary", path ?? string.Empty, $"删除素材文件或文件夹：{path}");
                return Results.Ok(new { deleted = true });
            }
            catch (MediaLibraryException exception)
            {
                return Results.BadRequest(new { message = exception.Message });
            }
        });
    }
}
