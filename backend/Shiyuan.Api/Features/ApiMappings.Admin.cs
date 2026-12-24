using Microsoft.AspNetCore.Authorization;
using Microsoft.EntityFrameworkCore;
using System.Text;
using Shiyuan.Api.Contracts;
using Shiyuan.Api.Data;
using Shiyuan.Api.Domain;
using Shiyuan.Api.Infrastructure;

namespace Shiyuan.Api.Features;

public static partial class ApiMappings
{
    private static void MapAdminApi(RouteGroupBuilder admin)
    {
        MapAdminInsightsComplianceApi(admin);
        MapAdminConfigurationApi(admin);
        MapAdminSupportAccessApi(admin);
        MapAdminCatalogGrowthApi(admin);
        MapAdminDeliveryGrantApi(admin);
        MapAdminMembershipSubscriptionApi(admin);
        MapAdminCommentsApi(admin);
        MapAdminFinanceOperationsApi(admin);
        MapAdminRechargePackagesApi(admin);
        MapAdminModerationApi(admin);
        MapAdminHomeCarouselApi(admin);
        MapAdminEmailRelayApi(admin);
        MapPageConfigEndpoints(admin);
    }

    private static object[] GetAdminModuleCatalog() => new object[]
    {
        new { key = "users", label = "用户管理", description = "账号、角色、余额、头像与用户生命周期管理", status = "completed" },
        new { key = "admin-roles", label = "管理员岗位与菜单权限", description = "管理员岗位、菜单权限与用户岗位绑定", status = "completed" },
        new { key = "resources", label = "资源管理", description = "资源条目、分类、价格、交付网盘、标签、上下架信息", status = "completed" },
        new { key = "membership", label = "会员与价格配置", description = "会员套餐、折扣策略、终身会员与价格配置", status = "completed" },
        new { key = "banners", label = "广告轮播图", description = "首页轮播、文案、排序、跳转与上下线管理", status = "completed" },
        new { key = "blog", label = "博客管理", description = "教程、公告、置顶内容与 SEO 友好 slug", status = "completed" },
        new { key = "site-settings", label = "SEO/站点配置", description = "站点标题、描述、关键词、canonical、robots、sitemap 与首页主视觉文案", status = "completed" },
        new { key = "login-security", label = "登录安全与二次验证", description = "登录锁定策略、管理员二次验证码、最近登录记录与后台策略配置", status = "completed" },
        new { key = "organizations", label = "组织与部门", description = "组织结构、部门负责人、成员归属与后台分权协同基础", status = "completed" },
        new { key = "inventory", label = "库存/交付策略", description = "库存上限、交付有效期、打开次数与交付水印策略", status = "completed" },
        new { key = "bundles", label = "资源组合包", description = "资源组合包、打包定价、公开详情与一键成单交付", status = "completed" },
        new { key = "campaigns", label = "活动与专题投放", description = "活动档期、专题投放位、落地页跳转和启停管理", status = "completed" },
        new { key = "payment", label = "支付通道配置", description = "余额、微信、支付宝等支付方式启停、排序与订单类型适配", status = "completed" },
        new { key = "notices", label = "公告与站内消息", description = "系统公告、红点提醒、弹窗通知和消息中心", status = "completed" },
        new { key = "media-assets", label = "媒体素材库", description = "图片、视频、附件和可复用素材统一管理", status = "completed" },
        new { key = "finance-report", label = "财务报表", description = "基于订单与退款真实聚合的营收、退款与资源贡献分析", status = "completed" },
        new { key = "qa", label = "问答运营", description = "用户提问、公示状态、回复内容与售后承接", status = "completed" },
        new { key = "orders", label = "订单看板", description = "成交、待支付、资源单与会员单汇总", status = "completed" },
        new { key = "operations", label = "运营配置中心", description = "将后台可扩展能力拆解为阶段化模块清单，便于逐步交付", status = "completed" }
    };

    private static async Task<object> GetOperationsSummaryAsync(AppDbContext db)
    {
        var pendingRefunds = await db.RefundRequests.CountAsync(x => x.Status == RefundStatus.Pending);
        var openTickets = await db.CustomerServiceTickets.CountAsync(x => x.Status == TicketStatus.Open || x.Status == TicketStatus.Processing);
        var openRiskEvents = await db.RiskEvents.CountAsync(x => x.Status == RiskEventStatus.Open);
        return new
        {
            total = 27,
            completed = 27,
            inProgress = 0,
            planned = 0,
            live = new
            {
                tickets = await db.CustomerServiceTickets.CountAsync(),
                openTickets,
                refunds = await db.RefundRequests.CountAsync(),
                pendingRefunds,
                openRiskEvents,
                auditLogs = await db.AuditLogs.CountAsync()
            }
        };
    }

    private static async Task<object> BuildOperationsCenterPayloadAsync(AppDbContext db)
    {
        var summary = await GetOperationsSummaryAsync(db);
        var openTickets = await db.CustomerServiceTickets.CountAsync(x => x.Status == TicketStatus.Open || x.Status == TicketStatus.Processing);
        var pendingRefunds = await db.RefundRequests.CountAsync(x => x.Status == RefundStatus.Pending);
        return new
        {
            summary,
            phases = new object[]
            {
                new { key = "phase-1", title = "第一阶段：交易后台基础盘", status = "completed", scope = new[] { "用户管理", "资源管理", "会员价格", "广告轮播图", "博客管理", "问答运营", "订单看板", "首页轮播联动" } },
                new { key = "phase-2", title = "第二阶段：运营配置中心", status = "completed", scope = new[] { "模块清单分组", "建设优先级标注", "已完成/进行中/规划中状态跟踪", "后台可视化交付路线图" } },
                new { key = "phase-4", title = "第四阶段：财务与合规", status = "completed", scope = new[] { "支付配置", "退款审批", "风控审计" } },
                new { key = "phase-5", title = "第五阶段：内容与生态", status = "completed", scope = new[] { "专题页", "CMS 素材库", "SEO 配置", "站内通知" } }
            },
            groups = new object[]
            {
                new
                {
                    key = "account",
                    title = "账号与权限",
                    description = "围绕用户、角色、组织与权限边界的后台能力",
                    items = new object[]
                    {
                        new { key = "users", title = "用户管理", status = "completed", description = "账号资料、角色、余额、头像、会员态与订单概览" },
                        new { key = "admins", title = "管理员与岗位权限", status = "completed", description = "已支持管理员岗位 CRUD、菜单权限配置、用户绑定 adminRoleId 与登录态权限回传" },
                        new { key = "organizations", title = "组织与部门", status = "completed", description = "已支持组织/部门 CRUD、负责人设置、成员归属绑定与后台用户列表联动展示" },
                        new { key = "login-security", title = "登录安全", status = "completed", description = "已支持后台配置登录失败阈值/锁定时长、管理员二次验证码校验、最近登录信息与锁定状态回看" },
                        new { key = "customer-service", title = "客服工单", status = "completed", description = $"已支持用户发起/查看工单、管理员分派处理，当前待处理 {openTickets} 单" }
                    }
                },
                new
                {
                    key = "product",
                    title = "商品、会员与资源供给",
                    description = "围绕资源、定价、库存、交付、会员权益展开",
                    items = new object[]
                    {
                        new { key = "resources", title = "资源管理", status = "completed", description = "资源增删改查、分类、标签、价格、交付网盘和上下架" },
                        new { key = "categories", title = "分类与导航配置", status = "completed", description = "分类、图标、主题色、首页入口和聚合导航" },
                        new { key = "membership", title = "会员与价格配置", status = "completed", description = "会员套餐、折扣率、终身会员、badge 和价格策略" },
                        new { key = "inventory", title = "资源库存/交付策略", status = "completed", description = "已支持库存上限、交付有效期、可打开次数与交付水印策略，购买/退款/打开交付链路已联动" },
                        new { key = "coupon", title = "优惠券与兑换码", status = "completed", description = "满减券、折扣券、订单类型限制、启停、后台 CRUD 与前端下单联动" },
                        new { key = "bundles", title = "套餐组合包", status = "completed", description = "已支持后台组合包 CRUD、公开组合包列表/详情、打包定价与一次购买解锁多个资源" }
                    }
                },
                new
                {
                    key = "marketing",
                    title = "营销增长与广告",
                    description = "围绕站点轮播与活动投放的后台能力",
                    items = new object[]
                    {
                        new { key = "banners", title = "广告轮播图", status = "completed", description = "首页轮播图、按钮、排序、启停和跳转联动主页" },
                        new { key = "campaigns", title = "活动与专题投放", status = "completed", description = "已支持后台活动 CRUD、首页投放位返回、档期启停和专题落地页跳转" },
                    }
                },
                new
                {
                    key = "content",
                    title = "内容运营与 CMS",
                    description = "面向博客、公告、专题、素材和 SEO 的内容后台",
                    items = new object[]
                    {
                        new { key = "blog", title = "博客管理", status = "completed", description = "教程、公告、置顶、封面图、slug 与首页内容联动" },
                        new { key = "qa", title = "问答运营", status = "completed", description = "用户提问、后台回复、公示状态和售后沉淀" },
                        new { key = "notices", title = "公告与站内消息", status = "completed", description = "已支持后台通知 CRUD、用户消息中心、未读红点与已读流转" },
                        new { key = "topics", title = "专题页/落地页管理", status = "completed", description = "已支持后台专题 CRUD、首页专题入口、公开专题列表、详情落地页与关联资源承接" },
                        new { key = "assets", title = "媒体素材库", status = "completed", description = "已支持媒体素材后台 CRUD、类型标记、缩略图与业务 usageTag 管理" },
                        new { key = "seo", title = "SEO/站点配置", status = "completed", description = "已支持站点标题、描述、关键词、首页主视觉、OG 图、robots、sitemap 与 canonical 配置" }
                    }
                },
                new
                {
                    key = "trade",
                    title = "交易、财务与风控",
                    description = "围绕订单、支付、结算、审计与风控的后台能力",
                    items = new object[]
                    {
                        new { key = "orders", title = "订单看板", status = "completed", description = "资源单、会员单、支付状态、金额和支付时间汇总" },
                        new { key = "payment", title = "支付通道配置", status = "completed", description = "已支持后台支付通道 CRUD、公开支付方式返回与余额支付启停控制" },
                        new { key = "refunds", title = "退款/售后", status = "completed", description = $"已支持退款申请、审批回退钱包与订单撤销，当前待审批 {pendingRefunds} 单" },
                        new { key = "finance", title = "财务报表", status = "completed", description = "已支持按 7/30/90 天查询订单与退款聚合、趋势走势与高收入资源排行" },
                        new { key = "audit", title = "审计日志与风控", status = "completed", description = $"已支持后台敏感操作审计日志与高金额结算风控事件，当前待处理风险 {await db.RiskEvents.CountAsync(x => x.Status == RiskEventStatus.Open)} 条" }
                    }
                }
            }
        };
    }
}
