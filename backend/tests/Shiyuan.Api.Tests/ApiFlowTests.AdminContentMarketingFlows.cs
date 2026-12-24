using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using FluentAssertions;
using Microsoft.Extensions.DependencyInjection;
using Shiyuan.Api.Data;

namespace Shiyuan.Api.Tests;

public partial class ApiFlowTests
{
    [Fact]
    public async Task Admin_ShouldUpdateSiteSettings_AndHomeEndpointShouldReflectChanges()
    {
        var login = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var authClient = CreateAuthorizedClient(login.Token);

        var before = await authClient.GetFromJsonAsync<SiteSettingsDto>("/api/admin/site-settings", JsonOptions);
        before.Should().NotBeNull();
        before!.SiteTitle.Should().NotBeNullOrWhiteSpace();
        before.DefaultThemeKey.Should().NotBeNullOrWhiteSpace();

        var update = await authClient.PutAsJsonAsync("/api/admin/site-settings", new
        {
            siteName = "拾源",
            siteTitle = "拾源｜后台 SEO 配置已生效",
            siteDescription = "新的站点 SEO 描述，用于首页与搜索摘要。",
            siteKeywords = "Shiyuan,源仓,SEO,后台配置",
            heroTitle = "新的首页主标题",
            heroSubtitle = "新的首页副标题，验证首页联动。",
            logoText = "源仓Pro",
            contactEmail = "support@example.com",
            copyrightEmail = "copyright@example.com",
            ogImageUrl = "https://example.com/og-updated.png",
            canonicalBaseUrl = "https://shiyuan.local",
            robots = "index,follow",
            sitemapUrl = "https://shiyuan.local/sitemap.xml",
            defaultThemeKey = "anime",
            homeLayoutVariant = "visual-story",
            listingDensityMode = "comfortable",
            heroPresentationMode = "visual-focus",
            cardStyleMode = "soft-illustrated",
            navStyleMode = "floating-panel",
            adminVisualDensity = "compact",
            decorationLevel = "high",
            featuredSectionOrder = "campaigns,featuredResources",
            hiddenHomeSections = "search"
        });

        update.StatusCode.Should().Be(HttpStatusCode.OK);
        var updated = JsonDocument.Parse(await update.Content.ReadAsStringAsync()).RootElement;
        updated.GetProperty("siteTitle").GetString().Should().Be("拾源｜后台 SEO 配置已生效");
        updated.GetProperty("heroTitle").GetString().Should().Be("新的首页主标题");
        updated.GetProperty("contactEmail").GetString().Should().Be("support@example.com");
        updated.GetProperty("copyrightEmail").GetString().Should().Be("copyright@example.com");
        updated.GetProperty("defaultThemeKey").GetString().Should().Be("anime");
        updated.GetProperty("homeLayoutVariant").GetString().Should().Be("visual-story");
        updated.GetProperty("listingDensityMode").GetString().Should().Be("comfortable");
        updated.GetProperty("heroPresentationMode").GetString().Should().Be("visual-focus");
        updated.GetProperty("cardStyleMode").GetString().Should().Be("soft-illustrated");
        updated.GetProperty("navStyleMode").GetString().Should().Be("floating-panel");
        updated.GetProperty("adminVisualDensity").GetString().Should().Be("compact");
        updated.GetProperty("decorationLevel").GetString().Should().Be("high");
        updated.GetProperty("featuredSectionOrder").GetString().Should().Be("campaigns,featuredResources,search,categories,feed");
        updated.GetProperty("hiddenHomeSections").GetString().Should().Be("search");

        var home = JsonDocument.Parse(await (await _client.GetAsync("/api/home")).Content.ReadAsStringAsync()).RootElement;
        home.GetProperty("siteSettings").GetProperty("siteTitle").GetString().Should().Be("拾源｜后台 SEO 配置已生效");
        home.GetProperty("siteSettings").GetProperty("contactEmail").GetString().Should().Be("support@example.com");
        home.GetProperty("siteSettings").GetProperty("copyrightEmail").GetString().Should().Be("copyright@example.com");
        home.GetProperty("siteSettings").GetProperty("defaultThemeKey").GetString().Should().Be("anime");
        home.GetProperty("siteSettings").TryGetProperty("homeLayoutVariant", out _).Should().BeFalse();
        home.GetProperty("siteSettings").TryGetProperty("cardStyleMode", out _).Should().BeFalse();
        home.GetProperty("siteSettings").GetProperty("featuredSectionOrder").GetString().Should().Be("campaigns,featuredResources,search,categories,feed");
        home.GetProperty("siteSettings").GetProperty("hiddenHomeSections").GetString().Should().Be("search");
        home.GetProperty("brand").GetProperty("heroTitle").GetString().Should().Be("新的首页主标题");
        home.GetProperty("brand").GetProperty("heroSubtitle").GetString().Should().Be("新的首页副标题，验证首页联动。");

        var robotsTxt = await (await _client.GetAsync("/api/robots.txt")).Content.ReadAsStringAsync();
        robotsTxt.Should().Contain("Sitemap: https://shiyuan.local/sitemap.xml");
    }

    [Fact]
    public async Task Admin_ShouldRejectInvalidThemePolicyValues_WhenUpdatingSiteSettings()
    {
        var login = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var authClient = CreateAuthorizedClient(login.Token);

        var response = await authClient.PutAsJsonAsync("/api/admin/site-settings", new
        {
            siteName = "拾源",
            siteTitle = "拾源｜无效主题策略",
            siteDescription = "验证后端对主题策略枚举值的限制。",
            siteKeywords = "Shiyuan,源仓,主题策略",
            heroTitle = "首页主标题",
            heroSubtitle = "首页副标题",
            logoText = "源仓",
            ogImageUrl = "https://example.com/og-updated.png",
            canonicalBaseUrl = "https://shiyuan.local",
            robots = "index,follow",
            sitemapUrl = "https://shiyuan.local/sitemap.xml",
            defaultThemeKey = "cyberpunk",
            homeLayoutVariant = "visual-story",
            listingDensityMode = "comfortable",
            heroPresentationMode = "visual-focus",
            cardStyleMode = "soft-illustrated",
            navStyleMode = "floating-panel",
            adminVisualDensity = "compact",
            decorationLevel = "high",
            featuredSectionOrder = "campaigns,featuredResources",
            hiddenHomeSections = "search"
        });

        response.StatusCode.Should().Be(HttpStatusCode.BadRequest);
        var payload = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;
        payload.GetProperty("message").GetString().Should().Contain("主题预设");
    }

    [Fact]
    public async Task Admin_ShouldNormalizeHiddenHomeSections_WhenUpdatingSiteSettings()
    {
        var login = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var authClient = CreateAuthorizedClient(login.Token);

        var response = await authClient.PutAsJsonAsync("/api/admin/site-settings", new
        {
            siteName = "拾源",
            siteTitle = "拾源｜首页显隐策略",
            siteDescription = "验证首页区块显隐策略的规范化与回传。",
            siteKeywords = "Shiyuan,源仓,显隐策略",
            heroTitle = "首页主标题",
            heroSubtitle = "首页副标题",
            logoText = "源仓",
            ogImageUrl = "https://example.com/og-updated.png",
            canonicalBaseUrl = "https://shiyuan.local",
            robots = "index,follow",
            sitemapUrl = "https://shiyuan.local/sitemap.xml",
            defaultThemeKey = "tech-cool",
            homeLayoutVariant = "split-dashboard",
            listingDensityMode = "compact",
            heroPresentationMode = "metric-focus",
            cardStyleMode = "glass",
            navStyleMode = "solid-panel",
            adminVisualDensity = "balanced",
            decorationLevel = "medium",
            featuredSectionOrder = "search,categories,featuredResources,campaigns,feed",
            hiddenHomeSections = " feed , categories , feed , unknown-section "
        });

        response.StatusCode.Should().Be(HttpStatusCode.OK);
        var payload = JsonDocument.Parse(await response.Content.ReadAsStringAsync()).RootElement;
        payload.GetProperty("hiddenHomeSections").GetString().Should().Be("feed,categories");

        var publicSettings = JsonDocument.Parse(await (await _client.GetAsync("/api/site-settings")).Content.ReadAsStringAsync()).RootElement;
        publicSettings.GetProperty("hiddenHomeSections").GetString().Should().Be("feed,categories");
    }

    [Fact]
    public async Task Admin_ShouldManageNotices_AndUserShouldSeeUnreadNoticeThenMarkAsRead()
    {
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);

        var create = await adminClient.PostAsJsonAsync("/api/admin/notices", new
        {
            title = "系统维护通知",
            summary = "今晚 23:00 进行升级维护",
            content = "本次升级将新增站内消息中心与红点提醒。",
            linkUrl = "/articles",
            badge = "维护",
            level = "Info",
            targetScope = "All",
            sortOrder = 1,
            isPinned = true,
            isPopup = true,
            isActive = true
        });

        create.StatusCode.Should().Be(HttpStatusCode.OK);
        var noticeId = JsonDocument.Parse(await create.Content.ReadAsStringAsync()).RootElement.GetProperty("id").GetInt32();

        var notices = JsonDocument.Parse(await (await adminClient.GetAsync("/api/admin/notices")).Content.ReadAsStringAsync()).RootElement;
        notices.EnumerateArray().Any(x => x.GetProperty("id").GetInt32() == noticeId).Should().BeTrue();

        var userLogin = await RegisterAndLoginAsync();
        using var userClient = CreateAuthorizedClient(userLogin.Token);

        var inboxBefore = JsonDocument.Parse(await (await userClient.GetAsync("/api/account/notices")).Content.ReadAsStringAsync()).RootElement;
        inboxBefore.GetProperty("unreadCount").GetInt32().Should().BeGreaterThan(0);
        inboxBefore.GetProperty("items").EnumerateArray().Any(x => x.GetProperty("id").GetInt32() == noticeId && !x.GetProperty("isRead").GetBoolean()).Should().BeTrue();

        var read = await userClient.PostAsync($"/api/account/notices/{noticeId}/read", null);
        read.StatusCode.Should().Be(HttpStatusCode.OK);

        var inboxAfter = JsonDocument.Parse(await (await userClient.GetAsync("/api/account/notices")).Content.ReadAsStringAsync()).RootElement;
        inboxAfter.GetProperty("items").EnumerateArray().Single(x => x.GetProperty("id").GetInt32() == noticeId).GetProperty("isRead").GetBoolean().Should().BeTrue();

        var readAll = await userClient.PostAsync("/api/account/notices/read-all", null);
        readAll.StatusCode.Should().Be(HttpStatusCode.OK);
        var inboxAllRead = JsonDocument.Parse(await (await userClient.GetAsync("/api/account/notices")).Content.ReadAsStringAsync()).RootElement;
        inboxAllRead.GetProperty("unreadCount").GetInt32().Should().Be(0);
    }

    [Fact]
    public async Task Admin_ShouldCreateUpdateDeleteTopicPage_AndPublicEndpointsShouldReturnFeaturedTopicDetail()
    {
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);

        var resources = await GetAllResourcesAsync();
        resources.Should().NotBeNull();
        var primaryResource = resources!.First();

        var create = await adminClient.PostAsJsonAsync("/api/admin/topics", new
        {
            title = "新手起站专题页",
            slug = $"topic-{Guid.NewGuid():N}"[..18],
            summary = "聚合新站冷启动所需资源、会员方案与操作建议。",
            content = "这里用于验证专题页后台 CRUD、公开列表与详情页能力。",
            coverImage = "/covers/article-mvp.jpg",
            heroTitle = "从 0 到 1 搭建资源站",
            heroSubtitle = "把资源、内容、会员与问答组合成可转化专题。",
            badge = "专题",
            ctaText = "查看资源合集",
            ctaLink = "/resources",
            sortOrder = 1,
            isFeatured = true,
            isActive = true,
            resourceIds = new[] { primaryResource.Id }
        });

        create.StatusCode.Should().Be(HttpStatusCode.OK);
        var createPayload = JsonDocument.Parse(await create.Content.ReadAsStringAsync()).RootElement;
        var topicId = createPayload.GetProperty("id").GetInt32();
        var topicSlug = createPayload.GetProperty("slug").GetString();
        topicSlug.Should().NotBeNullOrWhiteSpace();

        var adminTopics = JsonDocument.Parse(await (await adminClient.GetAsync("/api/admin/topics")).Content.ReadAsStringAsync()).RootElement;
        adminTopics.EnumerateArray().Any(x => x.GetProperty("id").GetInt32() == topicId).Should().BeTrue();

        var update = await adminClient.PutAsJsonAsync($"/api/admin/topics/{topicId}", new
        {
            title = "新手起站专题页（更新）",
            slug = topicSlug,
            summary = "更新后的专题摘要",
            content = "更新后的专题内容，用于验证详情联动。",
            coverImage = "/covers/guide.jpg",
            heroTitle = "搭建资源站的三条增长路径",
            heroSubtitle = "更新后的副标题",
            badge = "增长专题",
            ctaText = "查看 VIP",
            ctaLink = "/vip",
            sortOrder = 2,
            isFeatured = true,
            isActive = true,
            resourceIds = new[] { primaryResource.Id }
        });

        update.StatusCode.Should().Be(HttpStatusCode.OK);

        var publicListResponse = await _client.GetAsync("/api/topics");
        publicListResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        var publicList = JsonDocument.Parse(await publicListResponse.Content.ReadAsStringAsync()).RootElement;
        publicList.EnumerateArray().Any(x => x.GetProperty("id").GetInt32() == topicId && x.GetProperty("isFeatured").GetBoolean()).Should().BeTrue();

        var detailResponse = await _client.GetAsync($"/api/topics/{topicSlug}");
        detailResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        var detail = JsonDocument.Parse(await detailResponse.Content.ReadAsStringAsync()).RootElement;
        detail.GetProperty("topic").GetProperty("heroTitle").GetString().Should().Be("搭建资源站的三条增长路径");
        detail.GetProperty("topic").GetProperty("ctaLink").GetString().Should().Be("/vip");
        detail.GetProperty("resources").EnumerateArray().Any(x => x.GetProperty("id").GetInt32() == primaryResource.Id).Should().BeTrue();

        var home = JsonDocument.Parse(await (await _client.GetAsync("/api/home")).Content.ReadAsStringAsync()).RootElement;
        home.GetProperty("topics").EnumerateArray().Any(x => x.GetProperty("id").GetInt32() == topicId).Should().BeTrue();

        var delete = await adminClient.DeleteAsync($"/api/admin/topics/{topicId}");
        delete.StatusCode.Should().Be(HttpStatusCode.OK);

        var afterDelete = JsonDocument.Parse(await (await adminClient.GetAsync("/api/admin/topics")).Content.ReadAsStringAsync()).RootElement;
        afterDelete.EnumerateArray().Any(x => x.GetProperty("id").GetInt32() == topicId).Should().BeFalse();
    }

    [Fact]
    public async Task Admin_ShouldCreateUpdateDeleteCampaign_AndPublicEndpointsShouldReturnActiveHomeCampaigns()
    {
        var adminLogin = await LoginAsync("admin@shiyuan.local", "Admin123!");
        using var adminClient = CreateAuthorizedClient(adminLogin.Token);

        var create = await adminClient.PostAsJsonAsync("/api/admin/campaigns", new
        {
            title = "春季大促活动",
            slug = $"campaign-{Guid.NewGuid():N}"[..18],
            summary = "限时促销与专题引流活动",
            coverImage = "/covers/bundle.jpg",
            badge = "活动",
            placement = "HomeHero",
            landingPath = "/topics/growth-kickoff",
            topicSlug = "growth-kickoff",
            startsAt = DateTime.UtcNow.AddDays(-1),
            endsAt = DateTime.UtcNow.AddDays(7),
            sortOrder = 1,
            isActive = true
        });

        create.StatusCode.Should().Be(HttpStatusCode.OK);
        var createPayload = JsonDocument.Parse(await create.Content.ReadAsStringAsync()).RootElement;
        var campaignId = createPayload.GetProperty("id").GetInt32();
        var campaignSlug = createPayload.GetProperty("slug").GetString();
        campaignSlug.Should().NotBeNullOrWhiteSpace();

        var update = await adminClient.PutAsJsonAsync($"/api/admin/campaigns/{campaignId}", new
        {
            title = "春季大促活动（更新）",
            slug = campaignSlug,
            summary = "更新后的活动摘要",
            coverImage = "/covers/guide.jpg",
            badge = "限时活动",
            placement = "HomeHero",
            landingPath = "/topics/growth-kickoff",
            topicSlug = "growth-kickoff",
            startsAt = DateTime.UtcNow.AddDays(-1),
            endsAt = DateTime.UtcNow.AddDays(10),
            sortOrder = 2,
            isActive = true
        });

        update.StatusCode.Should().Be(HttpStatusCode.OK);

        var adminCampaigns = JsonDocument.Parse(await (await adminClient.GetAsync("/api/admin/campaigns")).Content.ReadAsStringAsync()).RootElement;
        adminCampaigns.EnumerateArray().Any(x => x.GetProperty("id").GetInt32() == campaignId && x.GetProperty("title").GetString() == "春季大促活动（更新）").Should().BeTrue();

        var publicResponse = await _client.GetAsync("/api/campaigns?placement=HomeHero");
        publicResponse.StatusCode.Should().Be(HttpStatusCode.OK);
        var publicPayload = JsonDocument.Parse(await publicResponse.Content.ReadAsStringAsync()).RootElement;
        publicPayload.EnumerateArray().Any(x => x.GetProperty("id").GetInt32() == campaignId && x.GetProperty("placement").GetString() == "HomeHero").Should().BeTrue();

        var home = JsonDocument.Parse(await (await _client.GetAsync("/api/home")).Content.ReadAsStringAsync()).RootElement;
        home.GetProperty("campaigns").EnumerateArray().Any(x => x.GetProperty("id").GetInt32() == campaignId).Should().BeTrue();

        var delete = await adminClient.DeleteAsync($"/api/admin/campaigns/{campaignId}");
        delete.StatusCode.Should().Be(HttpStatusCode.OK);

        var afterDeleteCampaigns = JsonDocument.Parse(await (await adminClient.GetAsync("/api/admin/campaigns")).Content.ReadAsStringAsync()).RootElement;
        afterDeleteCampaigns.EnumerateArray().Any(x => x.GetProperty("id").GetInt32() == campaignId).Should().BeFalse();
    }

}
