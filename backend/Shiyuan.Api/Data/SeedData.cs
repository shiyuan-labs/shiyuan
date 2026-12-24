using Microsoft.Extensions.Hosting;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Infrastructure;

namespace Shiyuan.Api.Data;

public static class SeedData
{
    private const int MinimumSeedResourcesPerCategory = 100;

    public static void Initialize(
        AppDbContext db,
        PasswordService passwordService,
        IConfiguration configuration,
        IHostEnvironment environment)
    {
        var allowDemoAccounts = configuration.GetValue<bool?>("Seed:DemoAccounts")
            ?? (environment.IsDevelopment() || environment.IsEnvironment("Testing"));
        var seedResources = configuration.GetValue("Seed:Resources", true);
        var seedDemoContent = configuration.GetValue("Seed:DemoContent", true);
        var publicBaseUrl = (configuration["Public:BaseUrl"] ?? "https://src.best").TrimEnd('/');
        var allowStaticAdminCode = configuration.GetValue<bool>("AdminTwoFactor:AllowStaticCode");
        var adminEmail = configuration["Seed:AdminEmail"]?.Trim();
        if (string.IsNullOrWhiteSpace(adminEmail)) adminEmail = "admin@shiyuan.local";
        var adminPassword = configuration["Seed:AdminPassword"];
        if (string.IsNullOrWhiteSpace(adminPassword))
        {
            if (environment.IsProduction() && !environment.IsEnvironment("Testing"))
            {
                throw new InvalidOperationException(
                    "Seed:AdminPassword must be configured before the first production database is created.");
            }
            adminPassword = "Admin123!";
        }
        var adminTwoFactorCode = configuration["Seed:AdminTwoFactorCode"] ?? (allowStaticAdminCode ? "246810" : string.Empty);
        var demoPassword = configuration["Seed:DemoPassword"] ?? "Demo123!";

        AdminRole superAdminRole;
        if (!db.AdminRoles.Any())
        {
            superAdminRole = new AdminRole
            {
                Name = "超级管理员",
                Code = "super-admin",
                Description = "拥有后台全部菜单权限与系统管理能力。",
                MenuPermissions = "admin.access,users,organizations,adminRoles,loginSecurity,emailRelays,tickets,resources,categories,membership,coupons,inventory,bundles,banners,campaigns,blog,topics,notices,qa,comments,moderation,seo,assets,payment,refunds,orders,financeReports,auditRisk,operationsCenter",
                SortOrder = 1,
                IsActive = true,
                IsSuperAdmin = true
            };
            db.AdminRoles.Add(superAdminRole);
            db.SaveChanges();
        }
        else
        {
            superAdminRole = db.AdminRoles.OrderBy(x => x.SortOrder).First();
        }

        var expectedSuperAdminPermissions = "admin.access,users,organizations,adminRoles,loginSecurity,emailRelays,tickets,resources,categories,membership,coupons,inventory,bundles,banners,campaigns,blog,topics,notices,qa,comments,moderation,seo,assets,payment,refunds,orders,financeReports,auditRisk,operationsCenter";
        if (!string.Equals(superAdminRole.MenuPermissions, expectedSuperAdminPermissions, StringComparison.Ordinal))
        {
            superAdminRole.MenuPermissions = expectedSuperAdminPermissions;
            db.SaveChanges();
        }

        User admin;
        User? demo = null;

        if (!db.Users.Any())
        {
            var seedPasswordError = PasswordPolicy.Validate(adminPassword);
            if (seedPasswordError is not null)
            {
                throw new InvalidOperationException($"Seed:AdminPassword does not meet the password policy: {seedPasswordError}");
            }
            admin = new User
            {
                Name = "站长",
                Email = adminEmail,
                PasswordHash = passwordService.Hash(adminPassword),
                Role = UserRole.Admin,
                AdminRoleId = superAdminRole.Id,
                WalletBalance = 99990,
                CheckInCoinBalance = 0m,
                AvatarUrl = "/avatars/builtin/anime-male-cool.svg",
                TwoFactorEnabled = true,
                TwoFactorCode = adminTwoFactorCode
            };
            db.Users.Add(admin);
            if (allowDemoAccounts)
            {
                demo = new User
                {
                    Name = "演示用户",
                    Email = "demo@shiyuan.local",
                    PasswordHash = passwordService.Hash(demoPassword),
                    Role = UserRole.User,
                    WalletBalance = 20000,
                    CheckInCoinBalance = 0m,
                    AvatarUrl = "/avatars/builtin/anime-female-sweet.svg"
                };
                db.Users.Add(demo);
            }
            db.SaveChanges();
        }
        else
        {
            admin = db.Users.FirstOrDefault(x => x.Email == adminEmail)
                ?? db.Users.First(x => x.Role == UserRole.Admin);
            demo = allowDemoAccounts
                ? db.Users.FirstOrDefault(x => x.Email == "demo@shiyuan.local")
                : null;
        }

        if (admin.AdminRoleId != superAdminRole.Id)
        {
            admin.AdminRoleId = superAdminRole.Id;
            db.SaveChanges();
        }

        var twoFactorChanged = false;
        if (!admin.TwoFactorEnabled)
        {
            admin.TwoFactorEnabled = true;
            twoFactorChanged = true;
        }
        if (allowStaticAdminCode && string.IsNullOrWhiteSpace(admin.TwoFactorCode))
        {
            admin.TwoFactorCode = adminTwoFactorCode;
            twoFactorChanged = true;
        }
        if (!allowStaticAdminCode && !string.IsNullOrWhiteSpace(admin.TwoFactorCode))
        {
            // Static 2FA codes are a development/testing fallback only.
            admin.TwoFactorCode = string.Empty;
            twoFactorChanged = true;
        }
        if (twoFactorChanged)
        {
            db.SaveChanges();
        }

        if (!db.LoginSecuritySettings.Any())
        {
            db.LoginSecuritySettings.Add(new LoginSecuritySettings
            {
                RequireAdminTwoFactor = true,
                MaxFailedAttempts = 3,
                LockoutMinutes = 15,
                UpdatedAt = DateTime.UtcNow
            });
            db.SaveChanges();
        }

        if (!db.SiteSettings.Any())
        {
            db.SiteSettings.Add(new SiteSettings
            {
                SiteName = "拾源",
                SiteTitle = "拾源 SRC.BEST｜源码、服务端、建站方案",
                SiteDescription = "拾源 SRC.BEST：源码、服务端、建站方案，站长直营，网盘交付。",
                SiteKeywords = "拾源,SRC.BEST,源码,服务端,建站方案,资源交易,会员系统",
                HeroTitle = "把资源交易站做成真正可成交的产品",
                HeroSubtitle = "资源只通过网盘链接交付，不提供站内上传与下载；支持 VIP、订单、问答、博客与后台运营配置。",
                LogoText = "拾源",
                OgImageUrl = "/covers/og-image.jpg",
                CanonicalBaseUrl = publicBaseUrl,
                Robots = "index,follow",
                SitemapUrl = $"{publicBaseUrl}/sitemap.xml",
                DefaultThemeKey = "tech-cool",
                HomeLayoutVariant = "split-dashboard",
                ListingDensityMode = "compact",
                HeroPresentationMode = "metric-focus",
                CardStyleMode = "glass",
                NavStyleMode = "solid-panel",
                AdminVisualDensity = "balanced",
                DecorationLevel = "medium",
                FeaturedSectionOrder = "search,categories,featuredResources,campaigns,feed",
                HiddenHomeSections = string.Empty
            });
            db.SaveChanges();
        }

        Category[] categories;
        if (!db.Categories.Any())
        {
            categories =
            [
                new Category { Name = "手游资源", Slug = "mobile", Description = "热门手游源码、服务端、后台与搭建文档", Icon = "Smartphone", AccentColor = "#f59e0b" },
                new Category { Name = "端游资源", Slug = "pc", Description = "经典端游服务端与运维实战方案", Icon = "Monitor", AccentColor = "#38bdf8" },
                new Category { Name = "网站源码", Slug = "web", Description = "商城、社区、支付与运营管理源码", Icon = "Globe", AccentColor = "#a78bfa" },
                new Category { Name = "搭建教程", Slug = "guide", Description = "部署教程、排障手册与视频说明", Icon = "BookOpen", AccentColor = "#34d399" }
            ];
            db.Categories.AddRange(categories);
            db.SaveChanges();
        }
        else
        {
            categories = db.Categories.OrderBy(x => x.Id).ToArray();
        }

        MembershipPlan[] plans;
        if (!db.MembershipPlans.Any())
        {
            plans =
            [
                new MembershipPlan { Name = "体验VIP", Slug = "trial-vip", DurationDays = 7, Price = 29, DiscountRate = 0.15m, Description = "7 天体验期，附问答优先权（寄售除外）", Badge = "体验" },
                new MembershipPlan { Name = "包月VIP", Slug = "month-vip", DurationDays = 30, Price = 89, DiscountRate = 0.25m, Description = "每月附赠问答加急（寄售除外）", Badge = "热门" },
                new MembershipPlan { Name = "终身VIP", Slug = "lifetime-vip", DurationDays = 0, Price = 399, DiscountRate = 0.40m, Description = "VIP 专区资源 0 元领取，专属客服与长期维护答疑", Badge = "超值", IsLifetime = true }
            ];
            db.MembershipPlans.AddRange(plans);
            db.SaveChanges();
        }
        else
        {
            plans = db.MembershipPlans.OrderBy(x => x.Id).ToArray();
        }

        ResourceItem[] resources =
        [
            new ResourceItem
            {
                Title = "星尘武侠手游整站方案",
                Slug = "stardust-wuxia-mobile",
                Summary = "含服务端部署文档、GM 管理后台、安卓壳接入说明。",
                Description = "原创整理版武侠手游运营方案，包含服务端、运营后台、排障文档、活动配置说明。资源以网盘形式交付，不提供站内下载。",
                CoverImage = "/covers/mobile.jpg",
                CategoryId = categories[0].Id,
                Price = 299,
                MemberPrice = 149,
                IsFeatured = true,
                VipIncluded = true,
                DemoUrl = "https://example.com/demo/mobile",
                PanUrl = "https://pan.example.com/stardust-wuxia",
                ExtractionCode = "WUX8",
                Tags = "手游,武侠,GM后台,搭建教程",
                Views = 9821,
                Sales = 182
            },
            new ResourceItem
            {
                Title = "霜火经典端游服务端",
                Slug = "frostfire-pc-server",
                Summary = "Windows/Linux 双环境部署，附数据库结构与维护脚本。",
                Description = "面向工作室与个人站长的端游资源包，提供部署、备份、公告配置与支付对接说明。",
                CoverImage = "/covers/pc.jpg",
                CategoryId = categories[1].Id,
                Price = 368,
                MemberPrice = 228,
                IsFeatured = true,
                VipIncluded = false,
                DemoUrl = "https://example.com/demo/pc",
                PanUrl = "https://pan.example.com/frostfire-pc",
                ExtractionCode = "PC88",
                Tags = "端游,服务端,数据库,部署",
                Views = 7320,
                Sales = 106
            },
            new ResourceItem
            {
                Title = "幻市虚拟商城源码",
                Slug = "phantom-market-web",
                Summary = "虚拟资源商城、会员体系、订单中心一体化源码。",
                Description = "适合站长二开与商业部署的完整商城源码，含前台、后台、支付适配接口设计与活动系统。",
                CoverImage = "/covers/web.jpg",
                CategoryId = categories[2].Id,
                Price = 199,
                MemberPrice = 99,
                IsFeatured = true,
                VipIncluded = true,
                DemoUrl = "https://example.com/demo/web",
                PanUrl = "https://pan.example.com/phantom-market",
                ExtractionCode = "WEB9",
                Tags = "网站源码,商城,支付,运营",
                Views = 11888,
                Sales = 264
            },
            new ResourceItem
            {
                Title = "新手搭建速通教程包",
                Slug = "starter-deployment-guide",
                Summary = "从环境准备到上云部署的图文教程合集。",
                Description = "适合新手的保姆级教程合集，覆盖环境安装、数据库恢复、域名解析、SSL、Nginx 反代与常见报错排查。",
                CoverImage = "/covers/guide.jpg",
                CategoryId = categories[3].Id,
                Price = 59,
                MemberPrice = 0,
                IsFeatured = false,
                VipIncluded = true,
                DemoUrl = "https://example.com/demo/guide",
                PanUrl = "https://pan.example.com/starter-guide",
                ExtractionCode = "GUID",
                Tags = "教程,部署,运维,新手",
                Views = 5421,
                Sales = 423
            },
            new ResourceItem
            {
                Title = "手游开服活动日历模板",
                Slug = "mobile-launch-ops-calendar",
                Summary = "适合手游开服节奏的活动排期、充值转化与公告模板。",
                Description = "围绕新服开服七天与首月留存，整理活动日历、礼包脚本、公告文案与后台配置建议。",
                CoverImage = "/covers/mobile.jpg",
                CategoryId = categories[0].Id,
                Price = 129,
                MemberPrice = 79,
                IsFeatured = false,
                VipIncluded = false,
                DemoUrl = "https://example.com/demo/mobile-calendar",
                PanUrl = "https://pan.example.com/mobile-calendar",
                ExtractionCode = "MOP7",
                Tags = "手游,开服,活动,运营",
                Views = 4680,
                Sales = 96
            },
            new ResourceItem
            {
                Title = "经典端游开区运维清单",
                Slug = "pc-launch-ops-checklist",
                Summary = "从开区前检查到异常回滚的端游运维 SOP。",
                Description = "提供开区前巡检、数据库备份、支付回调核验、峰值告警与回滚方案，适合端游稳定运营。",
                CoverImage = "/covers/pc.jpg",
                CategoryId = categories[1].Id,
                Price = 149,
                MemberPrice = 99,
                IsFeatured = false,
                VipIncluded = false,
                DemoUrl = "https://example.com/demo/pc-checklist",
                PanUrl = "https://pan.example.com/pc-checklist",
                ExtractionCode = "OPS6",
                Tags = "端游,运维,开区,巡检",
                Views = 4510,
                Sales = 88
            },
            new ResourceItem
            {
                Title = "资源站 SEO 栏目模板包",
                Slug = "resource-site-seo-column-pack",
                Summary = "栏目页标题、摘要、内链与专题跳转模板合集。",
                Description = "为资源站栏目页准备可复用 SEO 模板，包括标题结构、摘要策略、标签内链与专题页联动文案。",
                CoverImage = "/covers/web.jpg",
                CategoryId = categories[2].Id,
                Price = 99,
                MemberPrice = 49,
                IsFeatured = false,
                VipIncluded = true,
                DemoUrl = "https://example.com/demo/seo-pack",
                PanUrl = "https://pan.example.com/seo-pack",
                ExtractionCode = "SEO3",
                Tags = "网站源码,SEO,栏目,专题",
                Views = 4388,
                Sales = 81
            },
            new ResourceItem
            {
                Title = "支付对接排障手册",
                Slug = "payment-debug-guide",
                Summary = "支付回调、签名校验与异常订单处理全链路排障。",
                Description = "整理支付接入常见报错、签名校验陷阱、回调幂等与订单修复手册，适合商城和资源站共用。",
                CoverImage = "/covers/guide.jpg",
                CategoryId = categories[3].Id,
                Price = 79,
                MemberPrice = 19,
                IsFeatured = false,
                VipIncluded = true,
                DemoUrl = "https://example.com/demo/payment-debug",
                PanUrl = "https://pan.example.com/payment-debug",
                ExtractionCode = "PAY5",
                Tags = "教程,支付,排障,订单",
                Views = 4299,
                Sales = 73
            },
            new ResourceItem
            {
                Title = "手游客服工单应答模板",
                Slug = "mobile-support-reply-kit",
                Summary = "登录、充值、不到账、封禁申诉等高频回复模板。",
                Description = "覆盖手游站常见售后场景，提供客服话术、工单标签、升级路径与后台回复模板，减少移动端运营切换成本。",
                CoverImage = "/covers/mobile.jpg",
                CategoryId = categories[0].Id,
                Price = 89,
                MemberPrice = 39,
                IsFeatured = false,
                VipIncluded = false,
                DemoUrl = "https://example.com/demo/mobile-support",
                PanUrl = "https://pan.example.com/mobile-support",
                ExtractionCode = "SUP2",
                Tags = "手游,客服,工单,运营",
                Views = 3970,
                Sales = 67
            },
            new ResourceItem
            {
                Title = "商城活动页素材清单",
                Slug = "commerce-campaign-asset-pack",
                Summary = "首页活动位、专题页与弹窗所需素材清单与文案模板。",
                Description = "面向资源商城运营的活动资产包，含首页 Banner、专题页卖点、弹窗与导流链路的成套模板。",
                CoverImage = "/covers/web.jpg",
                CategoryId = categories[2].Id,
                Price = 139,
                MemberPrice = 69,
                IsFeatured = false,
                VipIncluded = false,
                DemoUrl = "https://example.com/demo/campaign-assets",
                PanUrl = "https://pan.example.com/campaign-assets",
                ExtractionCode = "ADS8",
                Tags = "网站源码,活动,素材,转化",
                Views = 3655,
                Sales = 58
            }
        ];
        if (seedResources && !db.Resources.Any())
        {
            db.Resources.AddRange(resources);
            db.SaveChanges();
        }
        else
        {
            resources = db.Resources.OrderBy(x => x.Id).ToArray();
        }

        if (seedResources && !db.Resources.Any(x => x.Slug == "consignment-classic-mobile-archive"))
        {
            db.Resources.Add(new ResourceItem
            {
                Title = "寄售 · 绝版手游整包",
                Slug = "consignment-classic-mobile-archive",
                Summary = "寄售商品，按寄售价交易，不参与会员折扣和会员免费。",
                Description = "寄售资源由第三方寄卖，平台仅提供交付凭证与售后协调。该商品不参与任何会员折扣、会员价或免费领取。",
                CoverImage = "/covers/mobile.jpg",
                CategoryId = categories[0].Id,
                Price = 188,
                MemberPrice = 88,
                IsFeatured = false,
                VipIncluded = false,
                DemoUrl = "https://example.com/demo/consignment",
                PanUrl = "https://pan.example.com/consignment-classic-mobile",
                ExtractionCode = "CS88",
                Tags = "手游,寄售,绝版,整包",
                Views = 1280,
                Sales = 12,
                CreatedAt = DateTime.UtcNow.AddDays(-1)
            });
            db.SaveChanges();
        }

        if (seedResources)
        {
            EnsureLargeCatalogSeed(db, categories);
        }
        resources = db.Resources.OrderBy(x => x.Id).ToArray();

        if (seedDemoContent && !db.Articles.Any())
        {
            db.Articles.AddRange(
                new Article
                {
                    Title = "四步完成资源站商业化 MVP",
                    Slug = "resource-commerce-mvp",
                    Type = ArticleType.Guide,
                    Excerpt = "从类目规划、资源包装到会员体系设计的落地建议。",
                    Content = "先搭建资源目录，再定义交付路径、会员权益、问答服务与售后 SOP。MVP 的核心是形成可持续成交闭环，而非堆砌功能。",
                    CoverImage = "/covers/article-mvp.jpg",
                    IsPinned = true
                },
                new Article
                {
                    Title = "清明活动：终身 VIP 限时直降",
                    Slug = "vip-spring-sale",
                    Type = ArticleType.Announcement,
                    Excerpt = "终身 VIP 限时特惠，开通即送 1 对 1 技术答疑。",
                    Content = "活动期间开通终身 VIP，可享站内 VIP 资源免费解锁与优先技术支持。",
                    CoverImage = "/covers/vip.jpg",
                    IsPinned = true
                }
            );
        }

        if (seedDemoContent && seedResources && resources.Length >= 3 && !db.Topics.Any())
        {
            db.Topics.AddRange(
                new TopicPage
                {
                    Title = "冷启动增长专题",
                    Slug = "growth-kickoff",
                    Summary = "聚合资源选型、内容分发、会员转化与问答运营的冷启动打法。",
                    Content = "适合运营同学把首页推广、资源包、VIP 和问答服务串成一条完整转化链路。",
                    CoverImage = "/covers/growth-topic.jpg",
                    HeroTitle = "从 0 到 1 搭建资源站增长闭环",
                    HeroSubtitle = "把资源、内容、会员、专题和用户消息做成真正能承接投放的落地页。",
                    Badge = "专题",
                    CtaText = "查看资源商城",
                    CtaLink = "/resources",
                    ResourceIds = string.Join(',', resources.Take(2).Select(x => x.Id)),
                    SortOrder = 1,
                    IsFeatured = true,
                    IsActive = true
                }
            );
        }

        if (seedDemoContent && seedResources && !db.Campaigns.Any())
        {
            db.Campaigns.AddRange(
                new Campaign
                {
                    Title = "春季大促活动",
                    Slug = "spring-growth-campaign",
                    Summary = "专题页与资源集合联动投放，适合首页承接与限时活动曝光。",
                    CoverImage = "/covers/campaign.jpg",
                    Badge = "活动",
                    Placement = "HomeHero",
                    LandingPath = "/topics/growth-kickoff",
                    TopicSlug = "growth-kickoff",
                    StartsAt = DateTime.UtcNow.AddDays(-2),
                    EndsAt = DateTime.UtcNow.AddDays(14),
                    SortOrder = 1,
                    IsActive = true
                }
            );
        }

        if (seedDemoContent && seedResources && resources.Length >= 3 && !db.ResourceBundles.Any())
        {
            db.ResourceBundles.AddRange(
                new ResourceBundle
                {
                    Title = "站长冷启动资源组合包",
                    Slug = "starter-growth-bundle",
                    Summary = "把商城源码、端游部署和运维教程打成首购组合包，适合新站长快速开站。",
                    Description = "适用于资源站冷启动阶段的一次性交付组合包，统一打包商城源码、端游服务端和部署教程，购买后自动解锁多个资源。",
                    CoverImage = "/covers/bundle.jpg",
                    Badge = "组合包",
                    CtaText = "立即打包购买",
                    Price = 499,
                    MemberPrice = 399,
                    ResourceIds = string.Join(',', resources.Take(3).Select(x => x.Id)),
                    SortOrder = 1,
                    IsFeatured = true,
                    IsActive = true
                }
            );
        }

        if (!db.PaymentChannels.Any())
        {
            db.PaymentChannels.AddRange(
                new PaymentChannel
                {
                    Name = "余额支付",
                    Code = "wallet",
                    Provider = "Wallet",
                    Description = "使用站内钱包余额直接完成支付。",
                    Badge = "默认",
                    SortOrder = 1,
                    IsActive = true,
                    SupportsResource = true,
                    SupportsMembership = true
                },
                new PaymentChannel
                {
                    Name = "微信支付",
                    Code = "wechatpay",
                    Provider = "WechatPay",
                    Description = "适用于公众号与移动端扫码支付场景。",
                    Badge = "推荐",
                    SortOrder = 2,
                    IsActive = true,
                    SupportsResource = true,
                    SupportsMembership = true
                }
            );
        }

        if (seedDemoContent && !db.Notices.Any())
        {
            db.Notices.AddRange(
                new Notice
                {
                    Title = "欢迎使用拾源后台新功能",
                    Summary = "站内消息中心已上线，可查看系统公告与运营提醒。",
                    Content = "本次更新带来了后台消息配置、前台红点提醒与用户已读流转。",
                    LinkUrl = "/articles",
                    Badge = "公告",
                    Level = NoticeLevel.Info,
                    TargetScope = "All",
                    SortOrder = 1,
                    IsPinned = true,
                    IsPopup = true,
                    IsActive = true
                },
                new Notice
                {
                    Title = "VIP 权益提醒",
                    Summary = "会员用户可优先查看运营更新与活动通知。",
                    Content = "后续这里将继续承接活动通知、支付提醒与系统公告。",
                    LinkUrl = "/vip",
                    Badge = "VIP",
                    Level = NoticeLevel.Success,
                    TargetScope = "All",
                    SortOrder = 2,
                    IsPinned = false,
                    IsPopup = false,
                    IsActive = true
                });
            db.SaveChanges();
        }

        if (seedDemoContent && !db.Banners.Any())
        {
            db.Banners.AddRange(
                new Banner
                {
                    Title = "首页主推：终身 VIP 直降专场",
                    Subtitle = "可在后台随时调整文案、跳转链接、排序与上下线状态。",
                    ImageUrl = "/covers/vip.jpg",
                    LinkUrl = "/vip",
                    LinkText = "立即开通",
                    Badge = "主推",
                    SortOrder = 1,
                    IsActive = true
                },
                new Banner
                {
                    Title = "资源包限时上新：运营专题合集",
                    Subtitle = "支持首页轮播、内容展示与后台配置。",
                    ImageUrl = "/covers/bundle.jpg",
                    LinkUrl = "/resources",
                    LinkText = "前往选购",
                    Badge = "上新",
                    SortOrder = 2,
                    IsActive = true
                },
                new Banner
                {
                    Title = "站长扶持计划",
                    Subtitle = "博客内容、联盟流量、分类配置与会员权益统一由管理台维护。",
                    ImageUrl = "/covers/growth-topic.jpg",
                    LinkUrl = "/articles",
                    LinkText = "查看方案",
                    Badge = "运营",
                    SortOrder = 3,
                    IsActive = true
                }
            );
        }

        if (seedDemoContent && !db.MediaAssets.Any())
        {
            db.MediaAssets.Add(
                new MediaAsset
                {
                    Name = "首页默认横幅",
                    Type = MediaAssetType.Image,
                    FileUrl = "/covers/bundle.jpg",
                    ThumbnailUrl = "/covers/bundle.jpg",
                    AltText = "拾源首页横幅",
                    UsageTag = "home-banner",
                    SortOrder = 1,
                    IsActive = true
                }
            );
        }

        var seedAuthor = demo ?? admin;
        if (seedDemoContent && seedResources && resources.Length >= 3 && !db.Comments.Any())
        {
            db.Comments.AddRange(
                new Comment { ResourceItemId = resources[0].Id, UserId = seedAuthor.Id, Content = "教程细致，适合新手部署。" },
                new Comment { ResourceItemId = resources[2].Id, UserId = seedAuthor.Id, Content = "后台功能比较全，适合直接商用二开。" }
            );
        }

        if (seedDemoContent && seedResources && resources.Length >= 3 && !db.Questions.Any())
        {
            db.Questions.AddRange(
                new ResourceQuestion { ResourceItemId = resources[0].Id, UserId = seedAuthor.Id, Content = "支持 Linux 部署吗？", Reply = "支持，资源内附 Linux 手工部署文档。", IsPublic = true, RepliedAt = DateTime.UtcNow },
                new ResourceQuestion { ResourceItemId = resources[2].Id, UserId = seedAuthor.Id, Content = "是否包含会员折扣逻辑？", Reply = "包含基础会员折扣逻辑与订单结算示例。", IsPublic = true, RepliedAt = DateTime.UtcNow }
            );
        }

        db.SaveChanges();
    }

    private static void EnsureLargeCatalogSeed(AppDbContext db, Category[] categories)
    {
        var primaryCategories = categories
            .Where(category => IsPrimaryCatalogCategory(category.Slug))
            .OrderBy(category => category.Id)
            .ToArray();

        var additions = new List<ResourceItem>();
        foreach (var category in primaryCategories)
        {
            var existingCount = db.Resources.Count(resource => resource.CategoryId == category.Id);
            for (var sequence = existingCount + 1; sequence <= MinimumSeedResourcesPerCategory; sequence++)
            {
                additions.Add(CreateCatalogBackfillResource(category, sequence));
            }
        }

        if (additions.Count == 0)
        {
            return;
        }

        db.Resources.AddRange(additions);
        db.SaveChanges();
    }

    private static bool IsPrimaryCatalogCategory(string slug)
    {
        return slug is "mobile" or "pc" or "web" or "guide";
    }

    private static ResourceItem CreateCatalogBackfillResource(Category category, int sequence)
    {
        var template = GetCatalogTemplate(category.Slug);
        var formattedSequence = sequence.ToString("D3");
        var price = template.BasePrice + sequence % 9 * 10;
        var memberPrice = Math.Max(0, price - template.MemberDiscount);

        return new ResourceItem
        {
            Title = $"{template.TitlePrefix}精选资源 {formattedSequence}",
            Slug = $"{category.Slug}-catalog-seed-{formattedSequence}",
            Summary = $"{category.Name}第 {sequence} 个可售资源，覆盖移动端商城列表、瀑布流与购买交付演示。",
            Description = $"用于补齐{category.Name}商城资源池的真实种子资源，包含价格、会员价、网盘交付、库存与标签字段，可直接参与列表、详情、下单和购买后查看资源流程。",
            CoverImage = template.CoverImage,
            CategoryId = category.Id,
            Price = price,
            MemberPrice = memberPrice,
            IsFeatured = sequence % 17 == 0,
            VipIncluded = sequence % 5 == 0,
            DemoUrl = $"https://example.com/demo/{category.Slug}/catalog-seed-{formattedSequence}",
            PanUrl = $"https://pan.example.com/{category.Slug}/catalog-seed-{formattedSequence}",
            ExtractionCode = $"{template.CodePrefix}{sequence % 10000:D4}"[..4],
            Tags = template.Tags,
            InventoryCapacity = 500 + sequence,
            DeliveryExpireDays = 30,
            DeliveryMaxOpenCount = 5,
            DeliveryWatermarkText = "仅供购买用户学习使用，请勿二次分发",
            Views = template.BaseViews + sequence * 23,
            Sales = template.BaseSales + sequence % 120,
            CreatedAt = DateTime.UtcNow.AddMinutes(-sequence)
        };
    }

    private static CatalogSeedTemplate GetCatalogTemplate(string slug)
    {
        return slug switch
        {
            "mobile" => new CatalogSeedTemplate("手游源码", "/covers/mobile.jpg", "手游,源码,服务端,GM后台", "M", 188, 60, 3000, 30),
            "pc" => new CatalogSeedTemplate("端游服务端", "/covers/pc.jpg", "端游,服务端,数据库,运维", "P", 238, 70, 2600, 24),
            "web" => new CatalogSeedTemplate("网站源码", "/covers/web.jpg", "网站源码,商城,支付,运营", "W", 128, 50, 3400, 42),
            "guide" => new CatalogSeedTemplate("搭建教程", "/covers/guide.jpg", "教程,部署,排障,运维", "G", 58, 30, 1800, 18),
            _ => new CatalogSeedTemplate("资源", "/covers/bundle.jpg", "资源,源码,交付", "R", 99, 40, 1000, 10)
        };
    }

    private sealed record CatalogSeedTemplate(
        string TitlePrefix,
        string CoverImage,
        string Tags,
        string CodePrefix,
        decimal BasePrice,
        decimal MemberDiscount,
        int BaseViews,
        int BaseSales);
}
