using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using FluentAssertions;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    private const string TinyPngBase64 =
        "iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAGUlEQVR4nGP4z8DwnxLMMGrAqAGjBgwXAwAwxP4QHCfkAAAAAABJRU5ErkJggg==";

    [Fact]
    public async Task Admin_MediaLibrary_ShouldManageFoldersAndFilesSafely()
    {
        var login = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(login.Token);

        var folderResponse = await adminClient.PostAsJsonAsync("/api/admin/media-library/folders", new
        {
            path = "",
            name = "测试素材"
        });
        folderResponse.StatusCode.Should().Be(HttpStatusCode.OK, await folderResponse.Content.ReadAsStringAsync());
        var folder = JsonDocument.Parse(await folderResponse.Content.ReadAsStringAsync()).RootElement;
        folder.GetProperty("path").GetString().Should().Be("测试素材");

        var upload = await UploadPngAsync(adminClient, "测试素材", "cover.png");
        upload.StatusCode.Should().Be(HttpStatusCode.OK, await upload.Content.ReadAsStringAsync());
        var uploaded = JsonDocument.Parse(await upload.Content.ReadAsStringAsync()).RootElement;
        uploaded.GetProperty("path").GetString().Should().Be("测试素材/cover.webp");
        uploaded.GetProperty("url").GetString().Should().StartWith("/media-library/");
        uploaded.GetProperty("contentType").GetString().Should().Be("image/webp");
        uploaded.GetProperty("size").GetInt64().Should().BeLessOrEqualTo(300 * 1024);
        File.Exists(Path.Combine(_factory.MediaRoot, "测试素材", "cover.webp")).Should().BeTrue();

        var listResponse = await adminClient.GetAsync($"/api/admin/media-library?path={Uri.EscapeDataString("测试素材")}");
        listResponse.StatusCode.Should().Be(HttpStatusCode.OK, await listResponse.Content.ReadAsStringAsync());
        var list = JsonDocument.Parse(await listResponse.Content.ReadAsStringAsync()).RootElement;
        list.GetProperty("path").GetString().Should().Be("测试素材");
        list.GetProperty("entries").EnumerateArray().Should().Contain(entry =>
            entry.GetProperty("name").GetString() == "cover.webp" &&
            entry.GetProperty("type").GetString() == "image");

        // Path traversal is rejected for listing, folder creation and upload targets.
        (await adminClient.GetAsync("/api/admin/media-library?path=..")).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await adminClient.GetAsync("/api/admin/media-library?path=..%2F..%2Fetc")).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await adminClient.PostAsJsonAsync("/api/admin/media-library/folders", new { path = "", name = "../evil" }))
            .StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var traversalUpload = await UploadPngAsync(adminClient, "..", "traversal.png");
        traversalUpload.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        // Disallowed extensions and mismatched contents are rejected.
        using (var badExtensionForm = new MultipartFormDataContent())
        {
            badExtensionForm.Add(new StringContent("测试素材"), "path");
            var badFile = new ByteArrayContent(Encoding.UTF8.GetBytes("<html>not an image</html>"));
            badFile.Headers.ContentType = new MediaTypeHeaderValue("text/html");
            badExtensionForm.Add(badFile, "file", "evil.html");
            var badExtension = await adminClient.PostAsync("/api/admin/media-library/upload", badExtensionForm);
            badExtension.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        }

        using (var badImageForm = new MultipartFormDataContent())
        {
            badImageForm.Add(new StringContent("测试素材"), "path");
            var badImage = new ByteArrayContent(Encoding.UTF8.GetBytes("<html>not an image</html>"));
            badImage.Headers.ContentType = new MediaTypeHeaderValue("image/png");
            badImageForm.Add(badImage, "file", "evil.png");
            var badImageResponse = await adminClient.PostAsync("/api/admin/media-library/upload", badImageForm);
            badImageResponse.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        }

        // Upload file names cannot escape the selected folder.
        var traversalName = await UploadPngAsync(adminClient, "测试素材", "..\\evil-cover.png");
        traversalName.StatusCode.Should().Be(HttpStatusCode.OK, await traversalName.Content.ReadAsStringAsync());
        var traversalNamePayload = JsonDocument.Parse(await traversalName.Content.ReadAsStringAsync()).RootElement;
        traversalNamePayload.GetProperty("path").GetString().Should().Be("测试素材/evil-cover.webp");
        traversalNamePayload.GetProperty("path").GetString().Should().NotContain("..");

        // Symlinks are skipped by listing and rejected when used as a path.
        var outside = Path.Combine(Path.GetTempPath(), $"shiyuan-media-outside-{Guid.NewGuid():N}");
        Directory.CreateDirectory(outside);
        var link = Path.Combine(_factory.MediaRoot, "escape-link");
        try
        {
            Directory.CreateSymbolicLink(link, outside);
            var rootList = JsonDocument.Parse(await (await adminClient.GetAsync("/api/admin/media-library?path=")).Content.ReadAsStringAsync()).RootElement;
            rootList.GetProperty("entries").EnumerateArray().Should().NotContain(entry =>
                entry.GetProperty("name").GetString() == "escape-link");
            (await adminClient.GetAsync("/api/admin/media-library?path=escape-link")).StatusCode.Should().Be(HttpStatusCode.BadRequest);
        }
        finally
        {
            if (Directory.Exists(link) || File.Exists(link)) Directory.Delete(link);
            if (Directory.Exists(outside)) Directory.Delete(outside, recursive: true);
        }

        // Non-empty folders must be cleared before deletion.
        (await adminClient.DeleteAsync($"/api/admin/media-library?path={Uri.EscapeDataString("测试素材")}"))
            .StatusCode.Should().Be(HttpStatusCode.BadRequest);
        (await adminClient.DeleteAsync($"/api/admin/media-library?path={Uri.EscapeDataString("测试素材/cover.webp")}"))
            .StatusCode.Should().Be(HttpStatusCode.OK);
        (await adminClient.DeleteAsync($"/api/admin/media-library?path={Uri.EscapeDataString("测试素材/evil-cover.webp")}"))
            .StatusCode.Should().Be(HttpStatusCode.OK);
        (await adminClient.DeleteAsync($"/api/admin/media-library?path={Uri.EscapeDataString("测试素材")}"))
            .StatusCode.Should().Be(HttpStatusCode.OK);

        // Anonymous users cannot reach the admin media library.
        (await _client.GetAsync("/api/admin/media-library")).StatusCode.Should().Be(HttpStatusCode.Unauthorized);
    }

    private async Task<HttpResponseMessage> UploadPngAsync(HttpClient client, string path, string fileName)
    {
        using var form = new MultipartFormDataContent();
        form.Add(new StringContent(path), "path");
        var file = new ByteArrayContent(Convert.FromBase64String(TinyPngBase64));
        file.Headers.ContentType = new MediaTypeHeaderValue("image/png");
        form.Add(file, "file", fileName);
        return await client.PostAsync("/api/admin/media-library/upload", form);
    }
}
