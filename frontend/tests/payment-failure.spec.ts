import { expect, test } from '@playwright/test';

const API = process.env.PUBLIC_E2E_API_URL ?? 'http://127.0.0.1:5300';

async function adminToken(request: any) {
  const codeResponse = await request.post(`${API}/api/auth/admin-verification-code`, {
    data: { email: 'admin@shiyuan.local' },
  });
  expect(codeResponse.ok(), await codeResponse.text()).toBeTruthy();
  const { devCode } = await codeResponse.json();
  expect(devCode, 'admin verification code must be available').toBeTruthy();
  const response = await request.post(`${API}/api/auth/admin-login`, {
    data: { email: 'admin@shiyuan.local', password: 'Admin123!', secondaryCode: devCode },
  });
  expect(response.ok(), await response.text()).toBeTruthy();
  return (await response.json()).token;
}

async function register(request: any, email: string) {
  const codeResponse = await request.post(`${API}/api/auth/verification-code`, { data: { email, purpose: 'register' } });
  expect(codeResponse.ok()).toBeTruthy();
  const { devCode } = await codeResponse.json();
  expect(devCode).toBeTruthy();
  const response = await request.post(`${API}/api/auth/register`, {
    data: { name: 'E2E 支付失败', email, password: 'Demo123!', verificationCode: devCode, acceptedTerms: true },
  });
  expect(response.ok(), await response.text()).toBeTruthy();
  return response.json();
}

test('@user insufficient balance keeps the order pending', async ({ request }) => {
  const email = `e2e-payfail-${Date.now().toString(36)}@shiyuan.local`;
  const buyer = await register(request, email);
  const headers = { Authorization: `Bearer ${buyer.token}` };
  const admin = await adminToken(request);
  const adjust = await request.post(`${API}/api/admin/users/${buyer.user.id}/wallet-adjustment`, {
    headers: { Authorization: `Bearer ${admin}` },
    data: {
      amount: 1 - buyer.user.walletBalance,
      reason: 'E2E 支付失败测试降低余额',
      requestId: `e2e-payfail-${Date.now()}`,
    },
  });
  expect(adjust.ok(), await adjust.text()).toBeTruthy();

  const list = await request.get(`${API}/api/resources?page=1&pageSize=100`);
  const resources = (await list.json()).items as Array<{ id: number; price: number; inventoryAvailable?: number; consignment?: boolean }>;
  const expensive = resources.find((item) => item.price > 1 && (item.inventoryAvailable ?? 1) > 0);
  expect(expensive, 'need a purchasable resource').toBeTruthy();

  const created = await request.post(`${API}/api/orders/resource`, {
    headers,
    data: { resourceId: expensive!.id },
  });
  expect(created.ok(), await created.text()).toBeTruthy();
  const order = await created.json();

  const pay = await request.post(`${API}/api/orders/${order.orderNo}/pay`, { headers });
  expect(pay.status()).toBe(400);
  expect(await pay.text()).toContain('余额不足');

  const detail = await request.get(`${API}/api/orders/${order.orderNo}`, { headers });
  expect(detail.ok()).toBeTruthy();
  expect((await detail.json()).status).toBe('Pending');
});

test('@user refund requires a paid order', async ({ request }) => {
  const email = `e2e-refundfail-${Date.now().toString(36)}@shiyuan.local`;
  const buyer = await register(request, email);
  const headers = { Authorization: `Bearer ${buyer.token}` };
  const list = await request.get(`${API}/api/resources?page=1&pageSize=100`);
  const resources = (await list.json()).items as Array<{ id: number; price: number }>;
  const cheap = resources.find((item) => item.price > 0 && item.price <= 800);
  expect(cheap).toBeTruthy();

  const created = await request.post(`${API}/api/orders/resource`, { headers, data: { resourceId: cheap!.id } });
  expect(created.ok()).toBeTruthy();
  const order = await created.json();

  const refund = await request.post(`${API}/api/account/refunds`, {
    headers,
    data: { orderNo: order.orderNo, reason: '未支付申请退款', detail: 'E2E' },
  });
  expect(refund.status()).toBe(400);
  expect(await refund.text()).toContain('仅已支付订单');
});

test('@user auth endpoint rate limit returns 429', async ({ request }) => {
  const responses: number[] = [];
  for (let index = 0; index < 35; index += 1) {
    const response = await request.post(`${API}/api/auth/login`, {
      data: { email: `rate-limit-${index}@shiyuan.local`, password: 'bad-password' },
    });
    responses.push(response.status());
  }
  expect(responses).toContain(429);
});
