using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using FluentAssertions;
using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using SkiaSharp;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task Moderation_Bans_After_Three_Violations_And_Allows_One_Appeal()
    {
        var buyer = await RegisterAndLoginAsync();
        using var buyerClient = CreateAuthorizedClient(buyer.Token);
        var admin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(admin.Token);

        var page = await _client.GetFromJsonAsync<ResourcePageDto>("/api/resources?page=1&pageSize=100", JsonOptions);
        var resource = page!.Items.Where(x => x.Price > 0 && x.Price <= 800 && (x.InventoryAvailable ?? 1) > 0).OrderBy(x => x.Price).First();
        var order = await buyerClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = resource.Id });
        order.StatusCode.Should().Be(HttpStatusCode.OK);
        var orderNo = JsonDocument.Parse(await order.Content.ReadAsStringAsync()).RootElement.GetProperty("orderNo").GetString();
        (await buyerClient.PostAsync($"/api/orders/{orderNo}/pay", null)).StatusCode.Should().Be(HttpStatusCode.OK);

        // 1. Every custom avatar waits for manual review, even a plain color image.
        var safeAvatar = await UploadAvatarAsync(buyerClient, CreateImage(640, 640, new SKColor(40, 100, 220)));
        safeAvatar.StatusCode.Should().Be(HttpStatusCode.OK);
        var safePayload = JsonDocument.Parse(await safeAvatar.Content.ReadAsStringAsync()).RootElement;
        safePayload.GetProperty("avatarReviewStatus").GetString().Should().Be("PendingReview");
        var defaultAvatarUrl = safePayload.GetProperty("avatarUrl").GetString();
        defaultAvatarUrl.Should().StartWith("/avatars/builtin/");
        defaultAvatarUrl.Should().EndWith(".svg");
        var safePendingAvatarUrl = safePayload.GetProperty("pendingAvatarUrl").GetString();
        safePendingAvatarUrl.Should().NotBeNullOrWhiteSpace();
        safePendingAvatarUrl.Should().NotContain($"/{buyer.User.Id}/");

        var pendingDashboard = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement;
        pendingDashboard.GetProperty("user").GetProperty("avatarReviewStatus").GetString().Should().Be("PendingReview");
        pendingDashboard.GetProperty("user").GetProperty("avatarUrl").GetString().Should().Be(safePendingAvatarUrl);
        pendingDashboard.GetProperty("user").GetProperty("approvedAvatarUrl").GetString().Should().Be(defaultAvatarUrl);

        // Approve the first upload so it becomes the approved avatar.
        (await adminClient.PostAsync($"/api/admin/avatar-reviews/{buyer.User.Id}/approve", null)).StatusCode.Should().Be(HttpStatusCode.OK);
        var approvedDashboard = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement;
        var approvedAvatarUrl = approvedDashboard.GetProperty("user").GetProperty("approvedAvatarUrl").GetString();
        approvedAvatarUrl.Should().EndWith(".webp");

        // 2. A new upload stays pending and the approved avatar remains visible.
        var riskyAvatar = await UploadAvatarAsync(buyerClient, CreateImage(640, 640, new SKColor(220, 170, 140)));
        riskyAvatar.StatusCode.Should().Be(HttpStatusCode.OK);
        var riskyPayload = JsonDocument.Parse(await riskyAvatar.Content.ReadAsStringAsync()).RootElement;
        riskyPayload.GetProperty("avatarReviewStatus").GetString().Should().Be("PendingReview");
        var pendingAvatarUrl = riskyPayload.GetProperty("pendingAvatarUrl").GetString();
        pendingAvatarUrl.Should().NotBeNullOrWhiteSpace();
        riskyPayload.GetProperty("avatarUrl").GetString().Should().Be(approvedAvatarUrl);

        var dashboard = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement;
        dashboard.GetProperty("user").GetProperty("avatarReviewStatus").GetString().Should().Be("PendingReview");
        dashboard.GetProperty("user").GetProperty("avatarUrl").GetString().Should().Be(pendingAvatarUrl);
        dashboard.GetProperty("user").GetProperty("approvedAvatarUrl").GetString().Should().Be(approvedAvatarUrl);

        // Reject the pending avatar -> violation 1.
        var reviews = JsonDocument.Parse(await (await adminClient.GetAsync($"/api/admin/avatar-reviews?status=PendingReview&search={Uri.EscapeDataString(buyer.User.Email)}&page=1&pageSize=20")).Content.ReadAsStringAsync()).RootElement;
        reviews.GetProperty("items").EnumerateArray().Should().Contain(x => x.GetProperty("id").GetInt32() == buyer.User.Id);
        var rejectAvatar = await adminClient.PostAsJsonAsync($"/api/admin/avatar-reviews/{buyer.User.Id}/reject", new { status = "Rejected", reason = "头像包含明显违规内容" });
        rejectAvatar.StatusCode.Should().Be(HttpStatusCode.OK);

        // 3. Clean comment auto-passes; risky comment stays pending.
        var cleanComment = await buyerClient.PostAsJsonAsync($"/api/resources/{resource.Id}/comments", new { content = "资源可以正常使用，教程清晰。" });
        cleanComment.StatusCode.Should().Be(HttpStatusCode.OK);
        JsonDocument.Parse(await cleanComment.Content.ReadAsStringAsync()).RootElement.GetProperty("moderationStatus").GetString().Should().Be("Approved");

        var riskyComment = await buyerClient.PostAsJsonAsync($"/api/resources/{resource.Id}/comments", new { content = "出售色情视频，加微信 abc123456" });
        riskyComment.StatusCode.Should().Be(HttpStatusCode.OK);
        JsonDocument.Parse(await riskyComment.Content.ReadAsStringAsync()).RootElement.GetProperty("moderationStatus").GetString().Should().Be("PendingReview");

        var publicComments = JsonDocument.Parse(await (await _client.GetAsync($"/api/resources/{resource.Id}/comments")).Content.ReadAsStringAsync()).RootElement;
        publicComments.EnumerateArray().Should().NotContain(x => x.GetProperty("content").GetString()!.Contains("出售色情视频"));

        var riskyCommentId = await FindCommentIdAsync(adminClient, buyer.User.Email, "出售色情视频");
        (await adminClient.PutAsJsonAsync($"/api/admin/comments/{riskyCommentId}/moderation", new { status = "Rejected", reason = "包含色情与联系方式" })).StatusCode.Should().Be(HttpStatusCode.OK);

        // 4. Another rejected comment triggers the third violation and auto-ban.
        var secondRisky = await buyerClient.PostAsJsonAsync($"/api/resources/{resource.Id}/comments", new { content = "赌博网站日赚兼职" });
        secondRisky.StatusCode.Should().Be(HttpStatusCode.OK);
        var secondId = await FindCommentIdAsync(adminClient, buyer.User.Email, "赌博网站");
        (await adminClient.PutAsJsonAsync($"/api/admin/comments/{secondId}/moderation", new { status = "Rejected", reason = "包含赌博与兼职广告" })).StatusCode.Should().Be(HttpStatusCode.OK);

        var bannedDashboard = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement;
        bannedDashboard.GetProperty("user").GetProperty("banned").GetBoolean().Should().BeTrue();
        bannedDashboard.GetProperty("user").GetProperty("violationCount").GetInt32().Should().Be(3);
        bannedDashboard.GetProperty("canAppealUnban").GetBoolean().Should().BeTrue();

        // Banned: no new order, no delivery access.
        (await buyerClient.PostAsJsonAsync("/api/orders/resource", new { resourceId = resource.Id })).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await buyerClient.PostAsync($"/api/resources/{resource.Slug}/delivery-open", null)).StatusCode.Should().Be(HttpStatusCode.BadRequest);

        // 5. One appeal only; admin approval unbans and resets violations.
        var appeal = await buyerClient.PostAsJsonAsync("/api/account/unban-appeal", new
        {
            realName = "张三",
            idCardNumber = "11010519491231002X",
            acceptedAgreement = true
        });
        appeal.StatusCode.Should().Be(HttpStatusCode.OK);
        var appealPayload = JsonDocument.Parse(await appeal.Content.ReadAsStringAsync()).RootElement;
        appealPayload.GetProperty("idCardMasked").GetString().Should().Be("110105********002X");

        (await buyerClient.PostAsJsonAsync("/api/account/unban-appeal", new
        {
            realName = "张三",
            idCardNumber = "11010519491231002X",
            acceptedAgreement = true
        })).StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var appeals = JsonDocument.Parse(await (await adminClient.GetAsync("/api/admin/unban-appeals?status=Pending&page=1&pageSize=20")).Content.ReadAsStringAsync()).RootElement;
        var appealId = appeals.GetProperty("items").EnumerateArray().First(x => x.GetProperty("userEmail").GetString() == buyer.User.Email).GetProperty("id").GetInt32();

        var adminNoticeList = JsonDocument.Parse(await (await adminClient.GetAsync("/api/account/notices?kind=admin")).Content.ReadAsStringAsync()).RootElement;
        var adminNotice = adminNoticeList.GetProperty("items").EnumerateArray()
            .First(x => x.GetProperty("targetScope").GetString() == "Admin"
                && x.GetProperty("referenceType").GetString() == "UnbanAppeal"
                && x.GetProperty("referenceId").GetInt32() == appealId);
        adminNotice.GetProperty("processingStatus").GetString().Should().Be("Pending");
        adminNotice.GetProperty("linkUrl").GetString().Should().StartWith("http");
        var systemNotices = JsonDocument.Parse(await (await adminClient.GetAsync("/api/account/notices?kind=system")).Content.ReadAsStringAsync()).RootElement;
        systemNotices.GetProperty("items").EnumerateArray().Should().NotContain(x => x.GetProperty("id").GetInt32() == adminNotice.GetProperty("id").GetInt32());

        (await adminClient.PutAsJsonAsync($"/api/admin/unban-appeals/{appealId}", new { status = "Approved", note = "已核验身份并接受保证协议" })).StatusCode.Should().Be(HttpStatusCode.OK);

        var processedAdminNotices = JsonDocument.Parse(await (await adminClient.GetAsync("/api/account/notices?kind=admin")).Content.ReadAsStringAsync()).RootElement;
        var processedNotice = processedAdminNotices.GetProperty("items").EnumerateArray().First(x => x.GetProperty("id").GetInt32() == adminNotice.GetProperty("id").GetInt32());
        processedNotice.GetProperty("processingStatus").GetString().Should().Be("Processed");
        processedNotice.GetProperty("processedBy").GetString().Should().NotBeNullOrWhiteSpace();
        processedNotice.GetProperty("processResult").GetString().Should().Contain("已通过");
        processedNotice.GetProperty("processedAt").ValueKind.Should().NotBe(JsonValueKind.Null);

        var unbannedDashboard = JsonDocument.Parse(await (await buyerClient.GetAsync("/api/account/dashboard")).Content.ReadAsStringAsync()).RootElement;
        unbannedDashboard.GetProperty("user").GetProperty("banned").GetBoolean().Should().BeFalse();
        unbannedDashboard.GetProperty("user").GetProperty("violationCount").GetInt32().Should().Be(0);
        (await buyerClient.PostAsync($"/api/resources/{resource.Slug}/delivery-open", null)).StatusCode.Should().Be(HttpStatusCode.OK);
    }

    [Fact]
    public async Task Admin_Image_Upload_Compresses_And_Generates_Thumbnail()
    {
        var admin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(admin.Token);
        var source = CreateImage(3000, 2000, new SKColor(30, 120, 200));

        using var form = new MultipartFormDataContent();
        var file = new ByteArrayContent(source);
        file.Headers.ContentType = new MediaTypeHeaderValue("image/png");
        form.Add(file, "file", "large-resource-cover.png");
        form.Add(new StringContent("压缩测试封面"), "name");
        form.Add(new StringContent("resource"), "purpose");

        var response = await adminClient.PostAsync("/api/admin/media-assets/upload", form);
        response.StatusCode.Should().Be(HttpStatusCode.OK, await response.Content.ReadAsStringAsync());
        var payload = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;
        var fileUrl = payload.GetProperty("fileUrl").GetString()!;
        var thumbnailUrl = payload.GetProperty("thumbnailUrl").GetString()!;
        fileUrl.Should().EndWith(".webp");
        thumbnailUrl.Should().EndWith(".webp");
        payload.GetProperty("contentType").GetString().Should().Be("image/webp");
        payload.GetProperty("format").GetString().Should().Be("WEBP");
        payload.GetProperty("fileSize").GetInt64().Should().BeGreaterThan(0);
        payload.GetProperty("updatedAt").GetDateTime().Should().BeCloseTo(DateTime.UtcNow, TimeSpan.FromMinutes(2));

        var environment = _factory.Services.GetRequiredService<IWebHostEnvironment>();
        var webRoot = environment.WebRootPath ?? Path.Combine(environment.ContentRootPath, "wwwroot");
        var imagePath = Path.Combine(webRoot, fileUrl.TrimStart('/').Replace('/', Path.DirectorySeparatorChar));
        File.Exists(imagePath).Should().BeTrue();
        var bytes = await File.ReadAllBytesAsync(imagePath);
        bytes.Length.Should().BeLessThan(400 * 1024);
        using var image = SKBitmap.Decode(bytes);
        image.Width.Should().BeLessThanOrEqualTo(1600);
        image.Height.Should().BeLessThanOrEqualTo(1200);

        var thumbPath = Path.Combine(webRoot, thumbnailUrl.TrimStart('/').Replace('/', Path.DirectorySeparatorChar));
        File.Exists(thumbPath).Should().BeTrue();
        using var thumb = SKBitmap.Decode(await File.ReadAllBytesAsync(thumbPath));
        thumb.Width.Should().BeLessThanOrEqualTo(480);
        thumb.Height.Should().BeLessThanOrEqualTo(360);

        using var videoForm = new MultipartFormDataContent();
        var videoBytes = new byte[64 * 1024];
        Random.Shared.NextBytes(videoBytes);
        videoBytes[0] = 0; videoBytes[1] = 0; videoBytes[2] = 0; videoBytes[3] = 0x18;
        Encoding.ASCII.GetBytes("ftyp").CopyTo(videoBytes, 4);
        Encoding.ASCII.GetBytes("mp42").CopyTo(videoBytes, 8);
        var videoFile = new ByteArrayContent(videoBytes);
        videoFile.Headers.ContentType = new MediaTypeHeaderValue("video/mp4");
        videoForm.Add(videoFile, "file", "demo.mp4");
        videoForm.Add(new StringContent("视频播放测试"), "name");
        var videoResponse = await adminClient.PostAsync("/api/admin/media-assets/upload-video", videoForm);
        videoResponse.StatusCode.Should().Be(HttpStatusCode.OK, await videoResponse.Content.ReadAsStringAsync());
        var videoPayload = JsonDocument.Parse(await videoResponse.Content.ReadAsStringAsync()).RootElement;
        videoPayload.GetProperty("type").GetString().Should().Be("Video");
        videoPayload.GetProperty("format").GetString().Should().Be("MP4");
        videoPayload.GetProperty("fileSize").GetInt64().Should().Be(videoBytes.Length);
        videoPayload.GetProperty("fileUrl").GetString().Should().EndWith(".mp4");

        using var fakeVideoForm = new MultipartFormDataContent();
        var fakeVideo = new ByteArrayContent(new byte[1024]);
        fakeVideo.Headers.ContentType = new MediaTypeHeaderValue("video/mp4");
        fakeVideoForm.Add(fakeVideo, "file", "fake.mp4");
        var fakeVideoResponse = await adminClient.PostAsync("/api/admin/media-assets/upload-video", fakeVideoForm);
        fakeVideoResponse.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task Admin_CanCropMediaImage_AndRestoreVersion()
    {
        var admin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(admin.Token);

        using var form = new MultipartFormDataContent();
        var file = new ByteArrayContent(CreateImage(800, 600, new SKColor(60, 130, 200)));
        file.Headers.ContentType = new MediaTypeHeaderValue("image/png");
        form.Add(file, "file", "crop-source.png");
        form.Add(new StringContent("裁剪版本测试"), "name");
        form.Add(new StringContent("resource"), "purpose");
        var upload = await adminClient.PostAsync("/api/admin/media-assets/upload", form);
        upload.StatusCode.Should().Be(HttpStatusCode.OK, await upload.Content.ReadAsStringAsync());
        var uploaded = JsonDocument.Parse(await upload.Content.ReadAsStringAsync()).RootElement;
        var assetId = uploaded.GetProperty("id").GetInt32();
        var originalUrl = uploaded.GetProperty("fileUrl").GetString();

        var crop = await adminClient.PostAsJsonAsync($"/api/admin/media-assets/{assetId}/crop", new { x = 100, y = 80, width = 400, height = 300 });
        crop.StatusCode.Should().Be(HttpStatusCode.OK, await crop.Content.ReadAsStringAsync());
        var cropped = JsonDocument.Parse(await crop.Content.ReadAsStringAsync()).RootElement;
        var croppedUrl = cropped.GetProperty("fileUrl").GetString();
        croppedUrl.Should().NotBe(originalUrl);
        cropped.GetProperty("format").GetString().Should().Be("WEBP");

        var environment = _factory.Services.GetRequiredService<IWebHostEnvironment>();
        var webRoot = environment.WebRootPath ?? Path.Combine(environment.ContentRootPath, "wwwroot");
        var croppedPath = Path.Combine(webRoot, croppedUrl!.TrimStart('/').Replace('/', Path.DirectorySeparatorChar));
        using (var croppedImage = SKBitmap.Decode(await File.ReadAllBytesAsync(croppedPath)))
        {
            croppedImage.Width.Should().Be(400);
            croppedImage.Height.Should().Be(300);
        }

        var versions = JsonDocument.Parse(await (await adminClient.GetAsync($"/api/admin/media-assets/{assetId}/versions")).Content.ReadAsStringAsync()).RootElement;
        var versionItems = versions.GetProperty("items").EnumerateArray().ToList();
        versionItems.Should().ContainSingle();
        versionItems[0].GetProperty("fileUrl").GetString().Should().Be(originalUrl);
        var versionId = versionItems[0].GetProperty("id").GetInt32();

        var restore = await adminClient.PostAsync($"/api/admin/media-assets/{assetId}/versions/{versionId}/restore", null);
        restore.StatusCode.Should().Be(HttpStatusCode.OK, await restore.Content.ReadAsStringAsync());
        JsonDocument.Parse(await restore.Content.ReadAsStringAsync()).RootElement.GetProperty("fileUrl").GetString().Should().Be(originalUrl);

        var afterRestore = JsonDocument.Parse(await (await adminClient.GetAsync($"/api/admin/media-assets/{assetId}/versions")).Content.ReadAsStringAsync()).RootElement;
        afterRestore.GetProperty("items").GetArrayLength().Should().Be(2);
    }

    [Fact]
    public async Task Admin_RemoteMediaCrop_ShouldRejectPrivateAddress()
    {
        var admin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(admin.Token);

        var created = await adminClient.PostAsJsonAsync("/api/admin/media-assets", new
        {
            name = "SSRF 回归测试",
            type = "Image",
            fileUrl = "http://127.0.0.1/internal-only.png",
            thumbnailUrl = "",
            altText = "",
            usageTag = "",
            sortOrder = 0,
            isActive = true
        });
        created.StatusCode.Should().Be(HttpStatusCode.OK, await created.Content.ReadAsStringAsync());
        var assetId = JsonDocument.Parse(await created.Content.ReadAsStringAsync()).RootElement.GetProperty("id").GetInt32();

        try
        {
            var crop = await adminClient.PostAsJsonAsync($"/api/admin/media-assets/{assetId}/crop", new
            {
                x = 0,
                y = 0,
                width = 10,
                height = 10
            });
            crop.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        }
        finally
        {
            (await adminClient.DeleteAsync($"/api/admin/media-assets/{assetId}")).StatusCode.Should().Be(HttpStatusCode.OK);
        }
    }

    private static async Task<HttpResponseMessage> UploadAvatarAsync(HttpClient client, byte[] bytes)
    {
        using var form = new MultipartFormDataContent();
        var file = new ByteArrayContent(bytes);
        file.Headers.ContentType = new MediaTypeHeaderValue("image/png");
        form.Add(file, "avatar", "avatar.png");
        return await client.PostAsync("/api/account/avatar", form);
    }

    private static byte[] CreateImage(int width, int height, SKColor color)
    {
        using var bitmap = new SKBitmap(new SKImageInfo(width, height, SKColorType.Rgba8888, SKAlphaType.Premul));
        using (var canvas = new SKCanvas(bitmap))
        {
            canvas.Clear(color);
            canvas.Flush();
        }
        using var image = SKImage.FromBitmap(bitmap);
        using var data = image.Encode(SKEncodedImageFormat.Png, 100);
        return data.ToArray();
    }

    private static async Task<int> FindCommentIdAsync(HttpClient adminClient, string email, string contentMarker)
    {
        var response = await adminClient.GetAsync($"/api/admin/comments?search={Uri.EscapeDataString(email)}&page=1&pageSize=100");
        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var payload = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;
        return payload.GetProperty("items").EnumerateArray()
            .First(x => x.GetProperty("content").GetString()!.Contains(contentMarker))
            .GetProperty("id").GetInt32();
    }
}
