using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using System.Text;
using Shiyuan.Api.Contracts;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Infrastructure;
using Shiyuan.Api.Platform.Media;
using Shiyuan.Api.Platform.Moderation;
using Shiyuan.Api.Platform.Orders;
using Shiyuan.Api.Platform.Storage;
using Shiyuan.Api.Platform.Verification;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static void MapAdminRoleMediaUserApi(RouteGroupBuilder admin)
    {
        admin.MapGet("/admin-roles", async (string? search, int? page, int? pageSize, AppDbContext db) =>
        {
            var query = db.AdminRoles.AsNoTracking().AsQueryable();
            if (!string.IsNullOrWhiteSpace(search))
            {
                var keyword = search.Trim();
                query = query.Where(x => x.Name.Contains(keyword) || x.Code.Contains(keyword) || x.Description.Contains(keyword));
            }
            var ordered = query.OrderBy(x => x.SortOrder).ThenByDescending(x => x.CreatedAt);
            if (!page.HasValue && !pageSize.HasValue)
                return Results.Ok((await ordered.ToListAsync()).Select(ToAdminRoleDto));

            var safePageSize = Math.Clamp(pageSize ?? 20, 1, 100);
            var safePage = Math.Max(page ?? 1, 1);
            var total = await query.CountAsync();
            var totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)safePageSize));
            safePage = Math.Min(safePage, totalPages);
            var items = await ordered.Skip((safePage - 1) * safePageSize).Take(safePageSize).ToListAsync();
            return Results.Ok(new { items = items.Select(ToAdminRoleDto), total, page = safePage, pageSize = safePageSize, totalPages });
        });

        admin.MapPost("/admin-roles", async (AdminUpsertAdminRoleRequest request, HttpContext context, AppDbContext db) =>
        {
            if (!await IsCurrentUserSuperAdminAsync(db, context))
                return Results.Json(new { message = "只有超级管理员可以创建或修改管理员岗位" }, statusCode: StatusCodes.Status403Forbidden);
            var validation = ValidateAdminRoleRequest(request);
            if (!validation.Success) return Results.BadRequest(new { message = validation.ErrorMessage });
            var code = NormalizeAdminRoleCode(request.Code);
            if (await db.AdminRoles.AnyAsync(x => x.Code == code))
                return Results.BadRequest(new { message = "管理员岗位编码已存在" });

            var adminRole = new AdminRole();
            ApplyAdminRole(adminRole, request);
            db.AdminRoles.Add(adminRole);
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "AdminRoleCreated", "AdminRole", adminRole.Id.ToString(), $"创建管理员岗位：{adminRole.Name} ({adminRole.Code})");
            return Results.Ok(ToAdminRoleDto(adminRole));
        });

        admin.MapPut("/admin-roles/{id:int}", async (int id, AdminUpsertAdminRoleRequest request, HttpContext context, AppDbContext db) =>
        {
            if (!await IsCurrentUserSuperAdminAsync(db, context))
                return Results.Json(new { message = "只有超级管理员可以创建或修改管理员岗位" }, statusCode: StatusCodes.Status403Forbidden);
            var adminRole = await db.AdminRoles.FindAsync(id);
            if (adminRole is null) return Results.NotFound();

            var validation = ValidateAdminRoleRequest(request);
            if (!validation.Success) return Results.BadRequest(new { message = validation.ErrorMessage });
            var code = NormalizeAdminRoleCode(request.Code);
            if (await db.AdminRoles.AnyAsync(x => x.Code == code && x.Id != id))
                return Results.BadRequest(new { message = "管理员岗位编码已存在" });

            var before = $"{adminRole.Name} / {adminRole.Code} / super={adminRole.IsSuperAdmin}";
            var previousPermissions = adminRole.MenuPermissions;
            var previousActive = adminRole.IsActive;
            var previousSuper = adminRole.IsSuperAdmin;
            ApplyAdminRole(adminRole, request);
            await db.SaveChangesAsync();

            var accessChanged = previousPermissions != adminRole.MenuPermissions
                || previousActive != adminRole.IsActive
                || previousSuper != adminRole.IsSuperAdmin;
            if (accessChanged)
            {
                // Existing admin tokens carry permission claims. Invalidate every
                // token bound to this role so revoked menus take effect immediately.
                var affectedUserIds = await db.Users
                    .Where(user => user.AdminRoleId == adminRole.Id)
                    .Select(user => user.Id)
                    .ToListAsync();
                if (affectedUserIds.Count > 0)
                {
                    await db.Users
                        .Where(user => affectedUserIds.Contains(user.Id))
                        .ExecuteUpdateAsync(setters => setters
                            .SetProperty(user => user.TokenVersion, user => user.TokenVersion + 1));
                    await db.UserSessions
                        .Where(session => affectedUserIds.Contains(session.UserId) && session.RevokedAt == null)
                        .ExecuteUpdateAsync(setters => setters
                            .SetProperty(session => session.RevokedAt, DateTime.UtcNow));
                }
            }

            await WriteAuditLogAsync(db, context, "AdminRoleUpdated", "AdminRole", adminRole.Id.ToString(), $"更新管理员岗位；之前：{before}；之后：{adminRole.Name} / {adminRole.Code} / super={adminRole.IsSuperAdmin}");
            return Results.Ok(ToAdminRoleDto(adminRole));
        });

        admin.MapDelete("/admin-roles/{id:int}", async (int id, HttpContext context, AppDbContext db) =>
        {
            if (!await IsCurrentUserSuperAdminAsync(db, context))
                return Results.Json(new { message = "只有超级管理员可以创建或修改管理员岗位" }, statusCode: StatusCodes.Status403Forbidden);
            var adminRole = await db.AdminRoles.FindAsync(id);
            if (adminRole is null) return Results.NotFound();
            if (adminRole.IsSuperAdmin)
                return Results.BadRequest(new { message = "内置超级管理员岗位不可删除" });
            if (await db.Users.AnyAsync(x => x.AdminRoleId == id))
                return Results.BadRequest(new { message = "仍有用户绑定该管理员岗位，无法删除" });

            var roleName = adminRole.Name;
            db.AdminRoles.Remove(adminRole);
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "AdminRoleDeleted", "AdminRole", id.ToString(), $"删除管理员岗位：{roleName}");
            return Results.Ok(new { deleted = true });
        });

        admin.MapGet("/media-assets", async (string? search, string? type, int? page, int? pageSize, AppDbContext db) =>
        {
            var query = db.MediaAssets.AsNoTracking().AsQueryable();
            if (!string.IsNullOrWhiteSpace(search))
            {
                var keyword = search.Trim();
                query = query.Where(x => x.Name.Contains(keyword) || x.UsageTag.Contains(keyword) || x.AltText.Contains(keyword));
            }
            if (!string.IsNullOrWhiteSpace(type) && Enum.TryParse<MediaAssetType>(type, true, out var assetType))
                query = query.Where(x => x.Type == assetType);
            var ordered = query.OrderBy(x => x.SortOrder).ThenByDescending(x => x.CreatedAt);
            if (!page.HasValue && !pageSize.HasValue)
                return Results.Ok((await ordered.ToListAsync()).Select(ToMediaAssetDto));

            var safePageSize = Math.Clamp(pageSize ?? 20, 1, 100);
            var safePage = Math.Max(page ?? 1, 1);
            var total = await query.CountAsync();
            var totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)safePageSize));
            safePage = Math.Min(safePage, totalPages);
            var items = await ordered.Skip((safePage - 1) * safePageSize).Take(safePageSize).ToListAsync();
            return Results.Ok(new { items = items.Select(ToMediaAssetDto), total, page = safePage, pageSize = safePageSize, totalPages });
        });

        admin.MapPost("/media-assets/upload", async (
            HttpContext context,
            AppDbContext db,
            IStorageService storage,
            ImageProcessingService images) =>
        {
            var file = context.Request.Form.Files.GetFile("file");
            if (file is null || file.Length == 0)
                return Results.BadRequest(new { message = "请选择图片文件" });
            if (file.Length > ImageProcessingService.MaxAssetBytes)
                return Results.BadRequest(new { message = "图片不能超过 20MB" });

            var ext = Path.GetExtension(file.FileName)?.ToLowerInvariant();
            if (ext != ".jpg" && ext != ".jpeg" && ext != ".png" && ext != ".webp")
                return Results.BadRequest(new { message = "仅支持 JPG、PNG、WebP 格式" });

            var purposeText = context.Request.Form["purpose"].ToString();
            var purpose = purposeText.ToLowerInvariant() switch
            {
                "resource" => ImagePurpose.Resource,
                "banner" => ImagePurpose.Banner,
                "article" => ImagePurpose.Article,
                _ => ImagePurpose.General
            };

            byte[] source;
            await using (var input = file.OpenReadStream())
            using (var buffer = new MemoryStream())
            {
                await input.CopyToAsync(buffer, context.RequestAborted);
                source = buffer.ToArray();
            }

            ProcessedImageSet processed;
            try
            {
                await using var processStream = new MemoryStream(source);
                processed = await images.ProcessAssetAsync(processStream, purpose, context.RequestAborted);
            }
            catch (Exception exception) when (exception is not OperationCanceledException)
            {
                return Results.BadRequest(new { message = "图片无法解析或格式不受支持，请更换 JPG/PNG/WebP 图片" });
            }

            await using var mainStream = new MemoryStream(processed.Main.Data);
            var main = await storage.SaveAsync(mainStream, $"asset{processed.Main.Extension}", processed.Main.ContentType, "media", context.RequestAborted);
            StoredFile? thumbnail = null;
            try
            {
                if (processed.Thumbnail is not null)
                {
                    await using var thumbStream = new MemoryStream(processed.Thumbnail.Data);
                    thumbnail = await storage.SaveAsync(thumbStream, $"thumb{processed.Thumbnail.Extension}", processed.Thumbnail.ContentType, "media", context.RequestAborted);
                }
            }
            catch
            {
                await storage.DeleteAsync(main.Key, context.RequestAborted);
                throw;
            }

            var name = context.Request.Form["name"].ToString().Trim();
            if (string.IsNullOrWhiteSpace(name)) name = Path.GetFileNameWithoutExtension(file.FileName);
            var asset = new MediaAsset
            {
                Name = string.IsNullOrWhiteSpace(name) ? "未命名素材" : name,
                Type = MediaAssetType.Image,
                FileUrl = main.Url,
                ThumbnailUrl = thumbnail?.Url ?? main.Url,
                ContentType = processed.Main.ContentType,
                FileSize = processed.Main.Data.Length,
                AltText = context.Request.Form["altText"].ToString().Trim(),
                UsageTag = context.Request.Form["usageTag"].ToString().Trim(),
                SortOrder = 0,
                IsActive = true
            };
            db.MediaAssets.Add(asset);
            await db.SaveChangesAsync(context.RequestAborted);
            await WriteAuditLogAsync(db, context, "MediaAssetUploaded", "MediaAsset", asset.Id.ToString(), $"上传图片素材：{asset.Name}，主图 {processed.Main.Width}x{processed.Main.Height}，{processed.Main.Data.Length / 1024}KB");
            return Results.Ok(ToMediaAssetDto(asset));
        });

        admin.MapPost("/media-assets/upload-video", async (HttpContext context, AppDbContext db, IStorageService storage) =>
        {
            const long maxVideoBytes = 100L * 1024 * 1024;
            var file = context.Request.Form.Files.GetFile("file");
            if (file is null || file.Length == 0)
                return Results.BadRequest(new { message = "请选择视频文件" });
            if (file.Length > maxVideoBytes)
                return Results.BadRequest(new { message = "视频不能超过 100MB" });

            var ext = Path.GetExtension(file.FileName)?.ToLowerInvariant();
            if (ext != ".mp4" && ext != ".webm" && ext != ".ogg")
                return Results.BadRequest(new { message = "仅支持 MP4、WebM、OGG 格式" });
            var contentType = ext switch
            {
                ".mp4" => "video/mp4",
                ".webm" => "video/webm",
                _ => "video/ogg"
            };

            await using (var headerStream = file.OpenReadStream())
            {
                var header = new byte[12];
                var headerLength = await headerStream.ReadAsync(header, context.RequestAborted);
                if (!MatchesVideoSignature(header, headerLength, ext))
                    return Results.BadRequest(new { message = "视频文件内容与扩展名不匹配" });
            }

            await using var input = file.OpenReadStream();
            var stored = await storage.SaveAsync(input, $"video{ext}", contentType, "media", context.RequestAborted);
            var name = context.Request.Form["name"].ToString().Trim();
            if (string.IsNullOrWhiteSpace(name)) name = Path.GetFileNameWithoutExtension(file.FileName);
            var asset = new MediaAsset
            {
                Name = string.IsNullOrWhiteSpace(name) ? "未命名视频" : name,
                Type = MediaAssetType.Video,
                FileUrl = stored.Url,
                ThumbnailUrl = string.Empty,
                ContentType = contentType,
                FileSize = file.Length,
                AltText = context.Request.Form["altText"].ToString().Trim(),
                UsageTag = context.Request.Form["usageTag"].ToString().Trim(),
                SortOrder = 0,
                IsActive = true,
                UpdatedAt = DateTime.UtcNow
            };
            db.MediaAssets.Add(asset);
            await db.SaveChangesAsync(context.RequestAborted);
            await WriteAuditLogAsync(db, context, "MediaAssetVideoUploaded", "MediaAsset", asset.Id.ToString(), $"上传视频素材：{asset.Name}，{file.Length / 1024 / 1024}MB");
            return Results.Ok(ToMediaAssetDto(asset));
        });

        admin.MapPost("/media-assets/{id:int}/crop", async (
            int id,
            AdminCropMediaAssetRequest request,
            HttpContext context,
            AppDbContext db,
            IStorageService storage,
            ImageProcessingService images,
            IHttpClientFactory httpClientFactory,
            IConfiguration configuration) =>
        {
            var asset = await db.MediaAssets.FirstOrDefaultAsync(x => x.Id == id);
            if (asset is null) return Results.NotFound();
            if (asset.Type != MediaAssetType.Image)
                return Results.BadRequest(new { message = "只有图片素材支持裁剪" });
            if (request.Width < 10 || request.Height < 10)
                return Results.BadRequest(new { message = "裁剪区域不能小于 10×10 像素" });

            byte[] source = Array.Empty<byte>();
            await using (var local = await storage.OpenReadAsync(asset.FileUrl, context.RequestAborted))
            {
                if (local is not null)
                {
                    await using var buffer = new MemoryStream();
                    await local.CopyToAsync(buffer, context.RequestAborted);
                    source = buffer.ToArray();
                }
            }

            if (source.Length == 0 && Uri.TryCreate(asset.FileUrl, UriKind.Absolute, out var remoteUri))
            {
                if (!configuration.GetValue<bool>("Media:AllowRemoteCrop"))
                {
                    return Results.BadRequest(new { message = "远程图片裁剪已关闭，请先上传到素材库再裁剪" });
                }
                try
                {
                    remoteUri = await RemoteUrlGuard.ValidateAsync(remoteUri, context.RequestAborted);
                    var client = httpClientFactory.CreateClient("remote-media");
                    using var response = await client.GetAsync(remoteUri, HttpCompletionOption.ResponseHeadersRead, context.RequestAborted);
                    if ((int)response.StatusCode is >= 300 and < 400)
                        return Results.BadRequest(new { message = "外部图片不允许重定向，请先上传到素材库再裁剪" });
                    if (!response.IsSuccessStatusCode)
                        return Results.BadRequest(new { message = "无法读取外部图片，请先上传到素材库再裁剪" });
                    if (response.Content.Headers.ContentLength > ImageProcessingService.MaxAssetBytes)
                        return Results.BadRequest(new { message = "外部图片不能超过 20MB" });
                    await using var remoteStream = await response.Content.ReadAsStreamAsync(context.RequestAborted);
                    await using var buffer = new MemoryStream();
                    var chunk = new byte[81920];
                    long total = 0;
                    int read;
                    while ((read = await remoteStream.ReadAsync(chunk, context.RequestAborted)) > 0)
                    {
                        total += read;
                        if (total > ImageProcessingService.MaxAssetBytes)
                            return Results.BadRequest(new { message = "外部图片不能超过 20MB" });
                        await buffer.WriteAsync(chunk.AsMemory(0, read), context.RequestAborted);
                    }
                    source = buffer.ToArray();
                }
                catch (Exception exception) when (exception is not OperationCanceledException)
                {
                    return Results.BadRequest(new { message = "无法读取外部图片，请先上传到素材库再裁剪" });
                }
            }

            if (source.Length == 0)
                return Results.BadRequest(new { message = "无法读取当前图片文件" });

            ProcessedImageSet processed;
            try
            {
                await using var input = new MemoryStream(source);
                processed = await images.ProcessCropAsync(input, request.X, request.Y, request.Width, request.Height, context.RequestAborted);
            }
            catch (Exception exception) when (exception is not OperationCanceledException)
            {
                return Results.BadRequest(new { message = "裁剪失败，请确认图片格式和裁剪区域" });
            }

            await using var mainStream = new MemoryStream(processed.Main.Data);
            var main = await storage.SaveAsync(mainStream, $"crop{processed.Main.Extension}", processed.Main.ContentType, "media", context.RequestAborted);
            StoredFile? thumbnail = null;
            try
            {
                if (processed.Thumbnail is not null)
                {
                    await using var thumbStream = new MemoryStream(processed.Thumbnail.Data);
                    thumbnail = await storage.SaveAsync(thumbStream, $"crop-thumb{processed.Thumbnail.Extension}", processed.Thumbnail.ContentType, "media", context.RequestAborted);
                }
            }
            catch
            {
                await storage.DeleteAsync(main.Key, context.RequestAborted);
                throw;
            }

            db.MediaAssetVersions.Add(NewMediaAssetVersion(asset, "裁剪前版本", context.User.GetUserId()));
            asset.FileUrl = main.Url;
            asset.ThumbnailUrl = thumbnail?.Url ?? main.Url;
            asset.ContentType = processed.Main.ContentType;
            asset.FileSize = processed.Main.Data.Length;
            asset.UpdatedAt = DateTime.UtcNow;
            await db.SaveChangesAsync(context.RequestAborted);
            await WriteAuditLogAsync(db, context, "MediaAssetCropped", "MediaAsset", asset.Id.ToString(), $"裁剪图片素材：{asset.Name}，区域 {request.Width}x{request.Height}");
            return Results.Ok(ToMediaAssetDto(asset));
        });

        admin.MapGet("/media-assets/{id:int}/versions", async (int id, AppDbContext db) =>
        {
            var asset = await db.MediaAssets.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id);
            if (asset is null) return Results.NotFound();
            var versions = await db.MediaAssetVersions.AsNoTracking()
                .Where(x => x.MediaAssetId == id)
                .OrderByDescending(x => x.CreatedAt)
                .ToListAsync();
            return Results.Ok(new { current = ToMediaAssetDto(asset), items = versions.Select(ToMediaAssetVersionDto) });
        });

        admin.MapPost("/media-assets/{id:int}/versions/{versionId:int}/restore", async (
            int id,
            int versionId,
            HttpContext context,
            AppDbContext db) =>
        {
            var asset = await db.MediaAssets.FirstOrDefaultAsync(x => x.Id == id);
            if (asset is null) return Results.NotFound();
            var version = await db.MediaAssetVersions.FirstOrDefaultAsync(x => x.Id == versionId && x.MediaAssetId == id);
            if (version is null) return Results.NotFound();
            if (asset.Type != MediaAssetType.Image)
                return Results.BadRequest(new { message = "只有图片素材支持版本回退" });

            db.MediaAssetVersions.Add(NewMediaAssetVersion(asset, "回退前版本", context.User.GetUserId()));
            asset.FileUrl = version.FileUrl;
            asset.ThumbnailUrl = string.IsNullOrWhiteSpace(version.ThumbnailUrl) ? version.FileUrl : version.ThumbnailUrl;
            asset.ContentType = version.ContentType;
            asset.FileSize = version.FileSize;
            asset.UpdatedAt = DateTime.UtcNow;
            await db.SaveChangesAsync(context.RequestAborted);
            await WriteAuditLogAsync(db, context, "MediaAssetVersionRestored", "MediaAsset", asset.Id.ToString(), $"回退素材版本 #{version.Id}：{asset.Name}");
            return Results.Ok(ToMediaAssetDto(asset));
        });

        admin.MapPost("/media-assets", async (AdminUpsertMediaAssetRequest request, HttpContext context, AppDbContext db) =>
        {
            var validation = ValidateMediaAssetRequest(request);
            if (!validation.Success) return Results.BadRequest(new { message = validation.ErrorMessage });

            var asset = new MediaAsset();
            ApplyMediaAsset(asset, request);
            db.MediaAssets.Add(asset);
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "MediaAssetCreated", "MediaAsset", asset.Id.ToString(), $"创建素材：{asset.Name} ({asset.Type})");
            return Results.Ok(ToMediaAssetDto(asset));
        });

        admin.MapPut("/media-assets/{id:int}", async (int id, AdminUpsertMediaAssetRequest request, HttpContext context, AppDbContext db) =>
        {
            var asset = await db.MediaAssets.FindAsync(id);
            if (asset is null) return Results.NotFound();

            var validation = ValidateMediaAssetRequest(request);
            if (!validation.Success) return Results.BadRequest(new { message = validation.ErrorMessage });

            var before = $"{asset.Name} / {asset.Type} / active={asset.IsActive}";
            var previousUrl = asset.FileUrl;
            var previousType = asset.Type;
            if (previousType == MediaAssetType.Image
                && !string.IsNullOrWhiteSpace(previousUrl)
                && !string.Equals(previousUrl, request.FileUrl.Trim(), StringComparison.Ordinal))
            {
                db.MediaAssetVersions.Add(NewMediaAssetVersion(asset, "替换图片链接前版本", context.User.GetUserId()));
            }
            ApplyMediaAsset(asset, request);
            if (!string.Equals(previousUrl, asset.FileUrl, StringComparison.Ordinal))
            {
                asset.FileSize = 0;
                asset.ContentType = string.Empty;
            }
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "MediaAssetUpdated", "MediaAsset", asset.Id.ToString(), $"更新素材；之前：{before}；之后：{asset.Name} / {asset.Type} / active={asset.IsActive}");
            return Results.Ok(ToMediaAssetDto(asset));
        });

        admin.MapDelete("/media-assets/{id:int}", async (int id, HttpContext context, AppDbContext db) =>
        {
            var asset = await db.MediaAssets.FindAsync(id);
            if (asset is null) return Results.NotFound();
            var name = asset.Name;
            db.MediaAssets.Remove(asset);
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "MediaAssetDeleted", "MediaAsset", id.ToString(), $"删除素材：{name}");
            return Results.Ok(new { deleted = true });
        });

        admin.MapGet("/users", async (string? search, string? role, bool? isDisabled, int? page, int? pageSize, AppDbContext db) =>
        {
            var safePageSize = Math.Clamp(pageSize ?? 20, 1, 100);
            var safePage = Math.Max(page ?? 1, 1);
            var query = db.Users.AsNoTracking().AsQueryable();
            if (!string.IsNullOrWhiteSpace(search))
            {
                var keyword = search.Trim();
                query = query.Where(x => x.Name.Contains(keyword) || x.Email.Contains(keyword));
            }
            if (!string.IsNullOrWhiteSpace(role) && Enum.TryParse<UserRole>(role, true, out var userRole))
                query = query.Where(x => x.Role == userRole);
            if (isDisabled.HasValue)
                query = isDisabled.Value
                    ? query.Where(x => x.DisabledAt != null)
                    : query.Where(x => x.DisabledAt == null);

            var total = await query.CountAsync();
            var totalPages = Math.Max(1, (int)Math.Ceiling(total / (double)safePageSize));
            safePage = Math.Min(safePage, totalPages);
            var users = await query.OrderByDescending(x => x.CreatedAt).ThenByDescending(x => x.Id)
                .Skip((safePage - 1) * safePageSize).Take(safePageSize).ToListAsync();
            var userIds = users.Select(x => x.Id).ToList();
            var now = DateTime.UtcNow;
            var activeSubscriptions = await db.MembershipSubscriptions
                .Where(x => userIds.Contains(x.UserId) && x.IsActive && x.StartsAt <= now && (x.ExpiresAt == null || x.ExpiresAt >= now))
                .ToListAsync();
            var plans = await db.MembershipPlans.ToDictionaryAsync(x => x.Id, x => x.Name);
            var orderCounts = await db.Orders.Where(x => userIds.Contains(x.UserId) && x.Status == OrderStatus.Paid)
                .GroupBy(x => x.UserId)
                .Select(x => new { UserId = x.Key, Count = x.Count() })
                .ToDictionaryAsync(x => x.UserId, x => x.Count);
            var adminRoles = await db.AdminRoles.ToDictionaryAsync(x => x.Id);
            var organizations = await db.Organizations.ToDictionaryAsync(x => x.Id, x => x.Name);
            var departments = await db.Departments.ToDictionaryAsync(x => x.Id, x => x.Name);

            return Results.Ok(new
            {
                items = users.Select(user =>
            {
                var subscription = activeSubscriptions.FirstOrDefault(x => x.UserId == user.Id);
                adminRoles.TryGetValue(user.AdminRoleId ?? 0, out var adminRole);
                return new
                {
                    user.Id,
                    user.Name,
                    user.Email,
                    user.Role,
                    user.WalletBalance,
                    user.CheckInCoinBalance,
                    user.AvatarUrl,
                    pendingAvatarUrl = user.PendingAvatarUrl,
                    avatarReviewStatus = user.AvatarReviewStatus.ToString(),
                    banned = user.BannedAt.HasValue,
                    banReason = user.BanReason,
                    violationCount = user.ViolationCount,
                    user.CreatedAt,
                    user.DisabledAt,
                    isDeleted = user.DisabledAt.HasValue && user.Email.EndsWith("@deleted.invalid"),
                    user.TwoFactorEnabled,
                    user.TermsAcceptedAt,
                    user.RegistrationIp,
                    user.RegistrationCountry,
                    user.RegistrationDevice,
                    user.RegistrationUserAgent,
                    user.LastLoginAt,
                    user.LastLoginIp,
                    user.LastLoginCountry,
                    user.LastLoginDevice,
                    user.LastLoginUserAgent,
                    user.LastFailedLoginAt,
                    user.LastFailedLoginIp,
                    user.FailedLoginAttempts,
                    user.LockedUntil,
                    adminRoleId = user.AdminRoleId,
                    adminRoleName = adminRole?.Name,
                    organizationId = user.OrganizationId,
                    organizationName = user.OrganizationId.HasValue ? organizations.GetValueOrDefault(user.OrganizationId.Value) : null,
                    departmentId = user.DepartmentId,
                    departmentName = user.DepartmentId.HasValue ? departments.GetValueOrDefault(user.DepartmentId.Value) : null,
                    menuPermissions = GetMenuPermissions(adminRole),
                    membership = subscription is null ? null : new
                    {
                        planName = plans.GetValueOrDefault(subscription.MembershipPlanId),
                        subscription.ExpiresAt,
                        subscription.IsActive
                    },
                    paidOrderCount = orderCounts.GetValueOrDefault(user.Id, 0)
                };
            }),
                total,
                page = safePage,
                pageSize = safePageSize,
                totalPages
            });
        });

        admin.MapPut("/users/{id:int}", async (int id, AdminUpdateUserRequest request, HttpContext context, AppDbContext db) =>
        {
            var user = await db.Users.FindAsync(id);
            if (user is null) return Results.NotFound();

            AdminRole? adminRole = null;
            if (request.AdminRoleId.HasValue)
            {
                adminRole = await db.AdminRoles.FindAsync(request.AdminRoleId.Value);
                if (adminRole is null) return Results.BadRequest(new { message = "管理员岗位不存在" });
            }

            Organization? organization = null;
            if (request.OrganizationId.HasValue)
            {
                organization = await db.Organizations.FindAsync(request.OrganizationId.Value);
                if (organization is null) return Results.BadRequest(new { message = "组织不存在" });
            }

            Department? department = null;
            if (request.DepartmentId.HasValue)
            {
                department = await db.Departments.FindAsync(request.DepartmentId.Value);
                if (department is null) return Results.BadRequest(new { message = "部门不存在" });
                if (!request.OrganizationId.HasValue || department.OrganizationId != request.OrganizationId.Value)
                    return Results.BadRequest(new { message = "部门不属于所选组织" });
            }

            if (request.WalletBalance.HasValue && request.WalletBalance.Value != user.WalletBalance)
                return Results.BadRequest(new { message = "请使用余额调整功能，确保钱包流水与余额一致" });
            if (request.IsDisabled == false && user.Email.EndsWith("@deleted.invalid"))
                return Results.BadRequest(new { message = "已注销账号无法恢复" });

            var before = $"姓名={user.Name}, 角色={user.Role}, 岗位={user.AdminRoleId}, 星币={user.WalletBalance}, 签到币={user.CheckInCoinBalance}, 组织={user.OrganizationId}, 部门={user.DepartmentId}, 禁用={user.DisabledAt.HasValue}";
            var previousRole = user.Role;
            var previousAdminRoleId = user.AdminRoleId;
            var requestedRole = ParseRole(request.Role);
            var requestedAdminRoleId = requestedRole == UserRole.Admin ? request.AdminRoleId : null;
            var roleChanged = previousRole != requestedRole || previousAdminRoleId != requestedAdminRoleId;
            var currentIsSuperAdmin = await IsCurrentUserSuperAdminAsync(db, context);
            if (!currentIsSuperAdmin && (previousRole == UserRole.Admin || roleChanged))
            {
                return Results.Json(new { message = "只有超级管理员可以修改管理员账号或授予管理员角色" }, statusCode: StatusCodes.Status403Forbidden);
            }
            if (requestedAdminRoleId.HasValue)
            {
                var requestedAdminRole = await db.AdminRoles.AsNoTracking().FirstOrDefaultAsync(role => role.Id == requestedAdminRoleId.Value);
                if (requestedAdminRole is null || !requestedAdminRole.IsActive)
                    return Results.BadRequest(new { message = "管理员岗位不存在或已停用" });
            }

            if (!string.IsNullOrWhiteSpace(request.Name))
            {
                var nameError = NicknamePolicy.ValidateLength(request.Name);
                if (nameError is not null) return Results.BadRequest(new { message = nameError });
                user.Name = request.Name.Trim();
            }
            if (request.AvatarUrl is not null) user.AvatarUrl = request.AvatarUrl.Trim();
            user.Role = requestedRole;
            user.AdminRoleId = requestedRole == UserRole.Admin ? requestedAdminRoleId : null;
            user.OrganizationId = request.OrganizationId;
            user.DepartmentId = request.DepartmentId;
            var accessChanged = previousRole != user.Role || previousAdminRoleId != user.AdminRoleId;
            if (request.IsDisabled.HasValue && request.IsDisabled.Value != user.DisabledAt.HasValue)
            {
                user.DisabledAt = request.IsDisabled.Value ? DateTime.UtcNow : null;
                accessChanged = true;
            }
            if (accessChanged)
            {
                user.TokenVersion += 1;
            }
            await db.SaveChangesAsync();
            if (accessChanged)
            {
                await UserSessionRevocation.RevokeAllAsync(db, user.Id);
            }
            await WriteAuditLogAsync(db, context, "UserUpdated", "User", user.Id.ToString(), $"更新用户；之前：{before}；之后：姓名={user.Name}, 角色={user.Role}, 岗位={user.AdminRoleId}, 星币={user.WalletBalance}, 签到币={user.CheckInCoinBalance}, 组织={user.OrganizationId}, 部门={user.DepartmentId}, 禁用={user.DisabledAt.HasValue}");
            return Results.Ok(ToUserDto(user, adminRole, organization, department));
        });

        admin.MapPost("/users/{id:int}/wallet-adjustment", async (
            int id,
            AdminWalletAdjustmentRequest request,
            HttpContext context,
            AppDbContext db,
            IOrderLock orderLock) =>
        {
            if (request.Amount == 0) return Results.BadRequest(new { message = "调整金额不能为 0" });
            if (string.IsNullOrWhiteSpace(request.Reason)) return Results.BadRequest(new { message = "请填写调整原因" });
            if (string.IsNullOrWhiteSpace(request.RequestId)) return Results.BadRequest(new { message = "缺少请求幂等键" });

            await using var guard = await orderLock.AcquireAsync($"user:{id}:payment", context.RequestAborted);
            var idempotencyKey = $"admin-adjust:{id}:{request.RequestId.Trim()}";
            var existing = await db.WalletTransactions.AsNoTracking()
                .FirstOrDefaultAsync(x => x.IdempotencyKey == idempotencyKey, context.RequestAborted);
            if (existing is not null)
            {
                return Results.Ok(new { balance = existing.BalanceAfter, idempotent = true });
            }

            await using var transaction = await db.Database.BeginTransactionAsync(context.RequestAborted);
            if (db.Database.IsNpgsql())
            {
                var lockKey = $"payment:user:{id}";
                await db.Database.ExecuteSqlInterpolatedAsync(
                    $"SELECT pg_advisory_xact_lock(hashtextextended({lockKey}, 0))",
                    context.RequestAborted);
            }

            var user = await db.Users.FirstOrDefaultAsync(x => x.Id == id, context.RequestAborted);
            if (user is null) return Results.NotFound();
            if (!await CanManageTargetUserAsync(db, context, user))
                return Results.Json(new { message = "只有超级管理员可以调整管理员账号" }, statusCode: StatusCodes.Status403Forbidden);
            if (user.DisabledAt.HasValue) return Results.BadRequest(new { message = "账号已禁用或注销" });

            var before = user.WalletBalance;
            var after = before + request.Amount;
            if (after < 0) return Results.BadRequest(new { message = "调整后余额不能为负数" });

            user.WalletBalance = after;
            var note = request.Reason.Trim();
            var walletTransaction = new WalletTransaction
            {
                UserId = user.Id,
                Amount = request.Amount,
                BalanceAfter = after,
                CheckInCoinAmount = 0m,
                CheckInCoinBalanceAfter = user.CheckInCoinBalance,
                Type = WalletTransactionType.AdminAdjustment,
                ReferenceType = "AdminAdjustment",
                ReferenceId = request.RequestId.Trim(),
                ReferenceNo = string.Empty,
                IdempotencyKey = idempotencyKey,
                Note = $"管理员调整：{note}"
            };
            db.WalletTransactions.Add(walletTransaction);
            await db.SaveChangesAsync(context.RequestAborted);
            await transaction.CommitAsync(context.RequestAborted);
            await WriteAuditLogAsync(db, context, "UserWalletAdjusted", "User", user.Id.ToString(), $"余额调整：{before} -> {after}，金额={request.Amount}，原因={note}，请求={request.RequestId.Trim()}");
            return Results.Ok(new
            {
                balance = after,
                checkInCoinBalance = user.CheckInCoinBalance,
                transactionId = walletTransaction.Id,
                idempotent = false
            });
        });

        admin.MapPost("/users/{id:int}/recharge-refund", async (
            int id,
            AdminRechargeRefundRequest request,
            HttpContext context,
            AppDbContext db,
            IOrderLock orderLock,
            CancellationToken cancellationToken) =>
        {
            if (request.Amount <= 0m) return Results.BadRequest(new { message = "退款金额必须大于 0" });
            if (string.IsNullOrWhiteSpace(request.Reason)) return Results.BadRequest(new { message = "请填写退款原因" });
            if (string.IsNullOrWhiteSpace(request.RequestId)) return Results.BadRequest(new { message = "缺少请求幂等键" });

            await using var guard = await orderLock.AcquireAsync($"user:{id}:payment", cancellationToken);
            var idempotencyKey = $"recharge-refund:{id}:{request.RequestId.Trim()}";
            var existing = await db.WalletTransactions.AsNoTracking()
                .FirstOrDefaultAsync(x => x.IdempotencyKey == idempotencyKey, cancellationToken);
            if (existing is not null)
            {
                return Results.Ok(new
                {
                    balance = existing.BalanceAfter,
                    checkInCoinBalance = existing.CheckInCoinBalanceAfter,
                    transactionId = existing.Id,
                    idempotent = true
                });
            }

            await using var transaction = await db.Database.BeginTransactionAsync(cancellationToken);
            if (db.Database.IsNpgsql())
            {
                var lockKey = $"payment:user:{id}";
                await db.Database.ExecuteSqlInterpolatedAsync(
                    $"SELECT pg_advisory_xact_lock(hashtextextended({lockKey}, 0))",
                    cancellationToken);
            }

            var user = await db.Users.FirstOrDefaultAsync(x => x.Id == id, cancellationToken);
            if (user is null) return Results.NotFound();
            if (!await CanManageTargetUserAsync(db, context, user))
                return Results.Json(new { message = "只有超级管理员可以操作管理员账号" }, statusCode: StatusCodes.Status403Forbidden);
            if (user.DisabledAt.HasValue) return Results.BadRequest(new { message = "账号已禁用或注销" });
            var before = user.WalletBalance;
            var after = before - request.Amount;
            if (after < 0m)
            {
                return Results.BadRequest(new
                {
                    message = $"账户星币不足：当前星币余额 {before:F2}，申请退款 {request.Amount:F2}"
                });
            }

            user.WalletBalance = after;
            var note = request.Reason.Trim();
            var referenceNo = request.ReferenceNo?.Trim() ?? string.Empty;
            var walletTransaction = new WalletTransaction
            {
                UserId = user.Id,
                Amount = -request.Amount,
                BalanceAfter = after,
                CheckInCoinAmount = 0m,
                CheckInCoinBalanceAfter = user.CheckInCoinBalance,
                Type = WalletTransactionType.RechargeRefund,
                ReferenceType = "RechargeRefund",
                ReferenceId = request.RequestId.Trim(),
                ReferenceNo = referenceNo,
                IdempotencyKey = idempotencyKey,
                Note = string.IsNullOrWhiteSpace(referenceNo)
                    ? $"充值星币退款：{note}"
                    : $"充值星币退款：{note}；渠道单号 {referenceNo}"
            };
            db.WalletTransactions.Add(walletTransaction);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
            await WriteAuditLogAsync(
                db,
                context,
                "UserRechargeRefunded",
                "User",
                user.Id.ToString(),
                $"充值星币退款：星币 {before} -> {after}，签到币 {user.CheckInCoinBalance} 不变，金额={request.Amount}，原因={note}，请求={request.RequestId.Trim()}");
            return Results.Ok(new
            {
                balance = after,
                checkInCoinBalance = user.CheckInCoinBalance,
                transactionId = walletTransaction.Id,
                idempotent = false
            });
        });

        admin.MapPost("/users/{id:int}/reset-password", async (int id, AdminResetUserPasswordRequest request, HttpContext context, AppDbContext db, PasswordService passwords) =>
        {
            var password = request.NewPassword?.Trim() ?? string.Empty;
            var passwordError = PasswordPolicy.Validate(password);
            if (passwordError is not null)
                return Results.BadRequest(new { message = passwordError });

            var user = await db.Users.FirstOrDefaultAsync(x => x.Id == id);
            if (user is null) return Results.NotFound();
            if (!await CanManageTargetUserAsync(db, context, user))
                return Results.Json(new { message = "只有超级管理员可以重置管理员密码" }, statusCode: StatusCodes.Status403Forbidden);
            if (user.DisabledAt.HasValue || user.Email.EndsWith("@deleted.invalid"))
                return Results.BadRequest(new { message = "已禁用或注销账号不能重置密码" });

            user.PasswordHash = passwords.Hash(password);
            user.TokenVersion += 1;
            user.FailedLoginAttempts = 0;
            user.LockedUntil = null;
            await db.SaveChangesAsync();
            await UserSessionRevocation.RevokeAllAsync(db, user.Id);
            await WriteAuditLogAsync(db, context, "UserPasswordResetByAdmin", "User", user.Id.ToString(), $"管理员重置用户登录密码：{user.Email}，旧登录状态已失效");
            return Results.Ok(new { success = true, message = "密码已更新，用户需要使用新密码重新登录" });
        });

        admin.MapPost("/users/{id:int}/force-logout", async (int id, HttpContext context, AppDbContext db) =>
        {
            var user = await db.Users.FirstOrDefaultAsync(x => x.Id == id);
            if (user is null) return Results.NotFound();
            if (!await CanManageTargetUserAsync(db, context, user))
                return Results.Json(new { message = "只有超级管理员可以强制管理员下线" }, statusCode: StatusCodes.Status403Forbidden);
            user.TokenVersion += 1;
            await db.SaveChangesAsync();
            await UserSessionRevocation.RevokeAllAsync(db, user.Id);
            await WriteAuditLogAsync(db, context, "UserForcedLogout", "User", user.Id.ToString(), $"强制下线用户：{user.Email}，TokenVersion={user.TokenVersion}");
            return Results.Ok(new { success = true, tokenVersion = user.TokenVersion });
        });

        admin.MapGet("/users/{id:int}/sessions", async (int id, HttpContext context, AppDbContext db) =>
        {
            var targetUser = await db.Users.AsNoTracking().FirstOrDefaultAsync(user => user.Id == id);
            if (targetUser is null)
            {
                return Results.NotFound();
            }
            if (!await CanManageTargetUserAsync(db, context, targetUser))
                return Results.Json(new { message = "只有超级管理员可以查看管理员登录设备" }, statusCode: StatusCodes.Status403Forbidden);

            var now = DateTime.UtcNow;
            var sessions = await db.UserSessions.AsNoTracking()
                .Where(session => session.UserId == id
                    && session.RevokedAt == null
                    && session.ExpiresAt > now)
                .OrderByDescending(session => session.LastUsedAt ?? session.CreatedAt)
                .Select(session => new
                {
                    session.Id,
                    session.CreatedAt,
                    session.LastUsedAt,
                    session.ExpiresAt,
                    session.AdminPortal,
                    session.IpAddress,
                    session.UserAgent
                })
                .ToListAsync();

            return Results.Ok(new
            {
                items = sessions.Select(session => new
                {
                    session.Id,
                    session.CreatedAt,
                    session.LastUsedAt,
                    session.ExpiresAt,
                    session.AdminPortal,
                    session.IpAddress,
                    userAgent = TrimTo(session.UserAgent, 200)
                })
            });
        });

        admin.MapDelete("/users/{id:int}/sessions/{sessionId:int}", async (int id, int sessionId, HttpContext context, AppDbContext db) =>
        {
            var targetUser = await db.Users.AsNoTracking().FirstOrDefaultAsync(user => user.Id == id);
            if (targetUser is null) return Results.NotFound();
            if (!await CanManageTargetUserAsync(db, context, targetUser))
                return Results.Json(new { message = "只有超级管理员可以操作管理员登录设备" }, statusCode: StatusCodes.Status403Forbidden);

            var session = await db.UserSessions.FirstOrDefaultAsync(
                item => item.Id == sessionId && item.UserId == id);
            if (session is null)
            {
                return Results.NotFound();
            }

            if (!session.RevokedAt.HasValue)
            {
                session.RevokedAt = DateTime.UtcNow;
                await db.SaveChangesAsync();
                await WriteAuditLogAsync(
                    db,
                    context,
                    "UserSessionRevoked",
                    "UserSession",
                    sessionId.ToString(),
                    $"管理员退出用户 #{id} 的{(session.AdminPortal ? "后台" : "前台")}设备会话，IP={session.IpAddress}");
            }

            return Results.Ok(new { success = true });
        });

        admin.MapPost("/users/{id:int}/unlock", async (int id, HttpContext context, AppDbContext db) =>
        {
            var user = await db.Users.FirstOrDefaultAsync(x => x.Id == id);
            if (user is null) return Results.NotFound();
            if (!await CanManageTargetUserAsync(db, context, user))
                return Results.Json(new { message = "只有超级管理员可以操作管理员账号" }, statusCode: StatusCodes.Status403Forbidden);
            var wasLocked = user.LockedUntil.HasValue && user.LockedUntil > DateTime.UtcNow;
            user.FailedLoginAttempts = 0;
            user.LockedUntil = null;
            await db.SaveChangesAsync();
            await WriteAuditLogAsync(db, context, "UserUnlocked", "User", user.Id.ToString(), $"解锁用户：{user.Email}，原锁定状态={wasLocked}");
            return Results.Ok(new { success = true, wasLocked });
        });

        admin.MapPost("/users/{id:int}/reset-two-factor", async (int id, HttpContext context, AppDbContext db) =>
        {
            var user = await db.Users.FirstOrDefaultAsync(x => x.Id == id);
            if (user is null) return Results.NotFound();
            if (!await CanManageTargetUserAsync(db, context, user))
                return Results.Json(new { message = "只有超级管理员可以重置管理员二次验证" }, statusCode: StatusCodes.Status403Forbidden);
            user.TwoFactorEnabled = false;
            user.TwoFactorCode = string.Empty;
            user.TokenVersion += 1;
            await db.SaveChangesAsync();
            await UserSessionRevocation.RevokeAllAsync(db, user.Id);
            await WriteAuditLogAsync(db, context, "UserTwoFactorReset", "User", user.Id.ToString(), $"重置用户二次验证：{user.Email}，TokenVersion={user.TokenVersion}");
            return Results.Ok(new { success = true });
        });

        admin.MapPost("/users/{id:int}/send-password-reset", async (int id, HttpContext context, AppDbContext db, VerificationCodeService verificationCodes) =>
        {
            var user = await db.Users.FirstOrDefaultAsync(x => x.Id == id);
            if (user is null) return Results.NotFound();
            if (!await CanManageTargetUserAsync(db, context, user))
                return Results.Json(new { message = "只有超级管理员可以操作管理员账号" }, statusCode: StatusCodes.Status403Forbidden);
            if (user.DisabledAt.HasValue || user.Email.EndsWith("@deleted.invalid"))
                return Results.BadRequest(new { message = "账号已禁用或注销" });
            var issued = await verificationCodes.IssueAsync("reset", user.Email, context.RequestAborted);
            if (!issued.Success)
                return Results.Json(new { message = issued.Error, retryAfterSeconds = issued.RetryAfterSeconds }, statusCode: StatusCodes.Status429TooManyRequests);
            await WriteAuditLogAsync(db, context, "UserPasswordResetSent", "User", user.Id.ToString(), $"管理员发送密码重置验证码：{user.Email}");
            return Results.Ok(new { sent = true, expiresInSeconds = issued.ExpiresInSeconds });
        });
    }

    private static bool MatchesVideoSignature(byte[] header, int length, string extension)
    {
        if (length < 4) return false;
        return extension switch
        {
            ".mp4" => length >= 8
                && (Encoding.ASCII.GetString(header, 4, 4) == "ftyp"
                    || Encoding.ASCII.GetString(header, 4, 4) == "styp"),
            ".webm" => header[0] == 0x1A && header[1] == 0x45 && header[2] == 0xDF && header[3] == 0xA3,
            ".ogg" => header[0] == (byte)'O' && header[1] == (byte)'g' && header[2] == (byte)'g' && header[3] == (byte)'S',
            _ => false
        };
    }

    private static async Task<bool> IsCurrentUserSuperAdminAsync(AppDbContext db, HttpContext context)
    {
        var userId = context.User.GetUserId();
        if (userId <= 0) return false;
        var adminRoleId = await db.Users.AsNoTracking()
            .Where(user => user.Id == userId && user.DisabledAt == null && user.Role == UserRole.Admin)
            .Select(user => user.AdminRoleId)
            .FirstOrDefaultAsync();
        if (!adminRoleId.HasValue) return false;
        return await db.AdminRoles.AsNoTracking()
            .AnyAsync(role => role.Id == adminRoleId.Value && role.IsActive && role.IsSuperAdmin);
    }

    private static async Task<bool> CanManageTargetUserAsync(AppDbContext db, HttpContext context, User target)
    {
        if (target.Role != UserRole.Admin) return true;
        return await IsCurrentUserSuperAdminAsync(db, context);
    }

    private static MediaAssetVersion NewMediaAssetVersion(MediaAsset asset, string note, int? createdByUserId)
        => new()
        {
            MediaAssetId = asset.Id,
            FileUrl = asset.FileUrl,
            ThumbnailUrl = asset.ThumbnailUrl,
            ContentType = asset.ContentType,
            FileSize = asset.FileSize,
            Note = note,
            CreatedByUserId = createdByUserId
        };

}
