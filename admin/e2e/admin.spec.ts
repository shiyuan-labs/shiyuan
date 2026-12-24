import { expect, test } from '@playwright/test';
import {
  ADMIN_CREDENTIALS,
  API_URL,
  adminApi,
  adminToken,
  apiLogin,
  loginAdmin,
  registerUser,
  requestAdminCode,
} from './helpers';

test.describe('Admin E2E', () => {
  test('admin can sign in and see the dashboard', async ({ page }) => {
    await loginAdmin(page);
    await expect(page.getByText('管理后台')).toBeVisible();
    await expect(page.locator('.ant-menu').getByText('概览', { exact: true })).toBeVisible();
  });

  test('RBAC hides menus and blocks APIs for restricted admins', async ({ page, request }) => {
    const token = await adminToken(request);
    const suffix = Date.now().toString(36);
    const roleResponse = await adminApi(request, token, 'post', '/api/admin/admin-roles', {
      name: `E2E 资源管理员 ${suffix}`,
      code: `e2e-${suffix}`,
      description: 'Playwright RBAC test role',
      sortOrder: 1,
      isActive: true,
      isSuperAdmin: false,
      menuPermissions: ['admin.access', 'resources'],
    });
    expect(roleResponse.ok(), await roleResponse.text()).toBeTruthy();
    const role = (await roleResponse.json()) as { id: number };

    const email = `e2e-rbac-${suffix}@shiyuan.local`;
    const password = 'Demo123!';
    const target = await registerUser(request, `E2E 受限成员 ${suffix}`, email, password);
    const updateResponse = await adminApi(request, token, 'put', `/api/admin/users/${target.user.id}`, {
      name: target.user.name,
      role: 'Admin',
      avatarUrl: '',
      adminRoleId: role.id,
    });
    expect(updateResponse.ok(), await updateResponse.text()).toBeTruthy();

    await page.goto('/login');
    await page.getByLabel('管理员邮箱').fill(email);
    await page.getByLabel('密码', { exact: true }).fill(password);
    const targetCode = await requestAdminCode(request, email);
    expect(targetCode, 'restricted admin code').toBeTruthy();
    await page.getByLabel('邮箱二次验证码').fill(targetCode!);
    await page.getByRole('button', { name: '登录后台' }).click();

    await expect(page.getByRole('heading', { name: '经营概览' })).toBeVisible();
    const menu = page.locator('.ant-menu');
    await menu.getByText('商品与营销', { exact: true }).click();
    await expect(menu.getByText('资源', { exact: true })).toBeVisible();
    await expect(menu.getByText('订单', { exact: true })).toHaveCount(0);

    await page.goto('/orders');
    await expect(page.getByRole('alert')).toContainText('没有该后台操作的权限');

    const restrictedToken = (await apiLogin(request, email, password)).token;
    const ordersResponse = await adminApi(request, restrictedToken, 'get', '/api/admin/orders');
    expect(ordersResponse.status()).toBe(403);
    const resourcesResponse = await adminApi(request, restrictedToken, 'get', '/api/admin/resources');
    expect(resourcesResponse.status()).toBe(200);
  });

  test('admin can create a resource, toggle it and edit it', async ({ page, request }) => {
    await loginAdmin(page);
    await page.goto('/resources');

    const suffix = Date.now().toString(36);
    const title = `E2E 资源 ${suffix}`;
    const slug = `e2e-resource-${suffix}`;

    await page.getByRole('button', { name: '新建资源' }).click();
    await expect(page.getByRole('dialog').getByText('新建资源')).toBeVisible();
    await page.locator('#title').fill(title);
    await page.locator('#slug').fill(slug);
    await page.locator('#summary').fill('Playwright 创建的资源');
    await page.locator('#categoryId').click();
    await page.locator('.ant-select-item-option').first().click();
    await page.locator('#price').fill('88');
    await page.locator('#memberPrice').fill('68');
    await page.getByRole('dialog').getByRole('button', { name: /创\s*建/ }).click();

    await expect(page.getByText('资源已创建')).toBeVisible();
    const row = page.getByRole('row', { name: new RegExp(title) });
    await expect(row).toBeVisible();

    await row.getByRole('button', { name: /下\s*架/ }).click();
    await page.locator('.ant-popconfirm').getByRole('button', { name: /确\s*定|OK/ }).click();
    await expect(row.getByText('已下架')).toBeVisible();

    await row.getByRole('button', { name: /上\s*架/ }).click();
    await page.locator('.ant-popconfirm').getByRole('button', { name: /确\s*定|OK/ }).click();
    await expect(row.getByText('在售')).toBeVisible();

    const token = await adminToken(request);
    const listResponse = await adminApi(request, token, 'get', '/api/admin/resources?page=1&pageSize=100');
    expect(listResponse.ok()).toBeTruthy();
    const resources = (await listResponse.json()) as { items: Array<{ id: number; slug: string }> };
    const created = resources.items.find((resource) => resource.slug === slug);
    expect(created).toBeTruthy();
    const deleteResponse = await adminApi(request, token, 'delete', `/api/admin/resources/${created!.id}`);
    expect(deleteResponse.ok(), await deleteResponse.text()).toBeTruthy();
  });

  test('admin can approve a refund and the wallet is restored', async ({ page, request }) => {
    const buyerEmail = `e2e-refund-${Date.now().toString(36)}@shiyuan.local`;
    const buyer = await registerUser(request, 'E2E 退款用户', buyerEmail);
    const initialBalance = (buyer.user as unknown as { walletBalance: number }).walletBalance;

    const resourcesResponse = await request.get(`${API_URL}/api/resources?page=1&pageSize=100`);
    expect(resourcesResponse.ok()).toBeTruthy();
    const resources = (await resourcesResponse.json()) as {
      items: Array<{ id: number; title: string; price: number; consignment?: boolean; inventoryAvailable?: number }>;
    };
    const resource = resources.items.find((item) =>
      item.price > 0 && item.price <= 800 && !item.consignment && (item.inventoryAvailable ?? 1) > 0);
    expect(resource, 'need a purchasable resource under 800 stars').toBeTruthy();

    const orderResponse = await request.post(`${API_URL}/api/orders/resource`, {
      headers: { Authorization: `Bearer ${buyer.token}` },
      data: { resourceId: resource!.id },
    });
    expect(orderResponse.ok(), await orderResponse.text()).toBeTruthy();
    const order = (await orderResponse.json()) as { orderNo: string };

    const payResponse = await request.post(`${API_URL}/api/orders/${order.orderNo}/pay`, {
      headers: { Authorization: `Bearer ${buyer.token}` },
    });
    expect(payResponse.ok(), await payResponse.text()).toBeTruthy();

    const refundResponse = await request.post(`${API_URL}/api/account/refunds`, {
      headers: { Authorization: `Bearer ${buyer.token}` },
      data: { orderNo: order.orderNo, reason: 'E2E 退款流程', detail: 'Playwright 自动化测试' },
    });
    expect(refundResponse.ok(), await refundResponse.text()).toBeTruthy();

    await loginAdmin(page);
    await page.goto(`/refunds?orderNo=${encodeURIComponent(order.orderNo)}`);
    const row = page.getByRole('row', { name: new RegExp(order.orderNo) });
    await expect(row).toBeVisible();
    await row.getByRole('button', { name: /通\s*过/ }).click();
    await expect(page.getByRole('dialog')).toContainText(order.orderNo);
    await page.getByPlaceholder('填写审批原因/备注').fill('E2E 自动化审批');
    await page.getByRole('button', { name: /确认退款/ }).click();
    await expect(page.getByText('退款已通过，钱包流水已生成')).toBeVisible();

    const dashboard = await request.get(`${API_URL}/api/account/dashboard`, {
      headers: { Authorization: `Bearer ${buyer.token}` },
    });
    expect(dashboard.ok(), await dashboard.text()).toBeTruthy();
    const summary = (await dashboard.json()) as { user: { walletBalance: number } };
    expect(summary.user.walletBalance).toBeCloseTo(initialBalance, 2);
  });
  test('admin can create a template-driven ad slot', async ({ page, request }) => {
    const suffix = Date.now().toString(36);
    const name = `E2E 模板广告 ${suffix}`;
    await loginAdmin(page);
    await page.goto('/ad-slots');
    await expect(page.getByRole('heading', { name: '广告位管理' })).toBeVisible();

    await page.getByRole('button', { name: '新建广告' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText('新建广告')).toBeVisible();
    const templateSelect = dialog.locator('.ant-select').first();
    await expect(templateSelect).toContainText('首页 · 顶部横幅');

    await templateSelect.click();
    await page.locator('.ant-select-dropdown').getByText('货源列表 · 悬浮卡片', { exact: true }).click();
    await expect(templateSelect).toContainText('货源列表 · 悬浮卡片');
    await expect(dialog.locator('#name')).toHaveValue('货源列表 · 悬浮卡片');

    await dialog.locator('#name').fill(name);
    await dialog.locator('#title').fill(`模板广告标题 ${suffix}`);
    await dialog.locator('#subtitle').fill('模板自动带出页面、位置和广告形式');
    await dialog.locator('#linkUrl').fill('/resources');
    await dialog.getByRole('button', { name: /创\s*建/ }).click();
    await expect(page.getByText('广告位已创建')).toBeVisible();

    const row = page.getByRole('row', { name: new RegExp(name) });
    await expect(row).toContainText('货源列表 · 悬浮卡片');
    await expect(row).toContainText('悬浮窗口');

    const token = await adminToken(request);
    const listResponse = await adminApi(request, token, 'get', `/api/admin/ad-slots?search=${encodeURIComponent(name)}&page=1&pageSize=20`);
    expect(listResponse.ok(), await listResponse.text()).toBeTruthy();
    const list = (await listResponse.json()) as { items: Array<{ id: number }> };
    const created = list.items[0];
    expect(created, 'created ad slot should be listed').toBeTruthy();
    const deleteResponse = await adminApi(request, token, 'delete', `/api/admin/ad-slots/${created!.id}`);
    expect(deleteResponse.ok(), await deleteResponse.text()).toBeTruthy();
  });

  test('admin content and config pages render with server paging', async ({ page, request }) => {
    const token = await adminToken(request);
    const suffix = Date.now().toString(36);
    const title = `E2E 轮播 ${suffix}`;
    const createResponse = await adminApi(request, token, 'post', '/api/admin/banners', {
      title,
      subtitle: 'Playwright content E2E',
      imageUrl: '/uploads/e2e-banner.png',
      linkUrl: '/resources',
      linkText: '查看资源',
      badge: 'E2E',
      sortOrder: 99,
      isActive: true,
    });
    expect(createResponse.ok(), await createResponse.text()).toBeTruthy();
    const banner = (await createResponse.json()) as { id: number };

    try {
      await loginAdmin(page);
      await page.goto('/banners');
      await expect(page.getByRole('heading', { name: '轮播图管理' })).toBeVisible();
      await expect(page.getByRole('row', { name: new RegExp(title) })).toBeVisible();
      await expect(page.getByRole('button', { name: /首\s*页/ })).toBeVisible();
      await expect(page.getByRole('button', { name: /末\s*页/ })).toBeVisible();

      const pages: Array<[string, string]> = [
        ['/ad-slots', '广告位管理'],
        ['/articles', '文章管理'],
        ['/topics', '专题管理'],
        ['/notices', '公告管理'],
        ['/questions', '问答管理'],
        ['/utm-channels', '渠道追踪'],
        ['/campaigns', '活动管理'],
        ['/media-assets', '素材库'],
        ['/payment-channels', '支付通道'],
        ['/site-settings', '站点设置'],
      ];
      for (const [path, heading] of pages) {
        await page.goto(path);
        await expect(page.getByRole('heading', { name: heading })).toBeVisible();
        if (path !== '/site-settings') {
          await expect(page.getByRole('button', { name: /末\s*页/ })).toBeVisible();
        }
      }
      await page.goto('/page-configs');
      await expect(page.getByRole('heading', { name: '页面文案' })).toBeVisible();
      await expect(page.locator('.page-config-row').first()).toBeVisible();
    } finally {
      await adminApi(request, token, 'delete', `/api/admin/banners/${banner.id}`);
    }
  });

});
