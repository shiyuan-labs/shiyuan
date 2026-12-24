import { expect, type APIRequestContext, type Page } from '@playwright/test';

export const API_URL = process.env.ADMIN_E2E_API_URL ?? 'http://127.0.0.1:5300';

export const ADMIN_CREDENTIALS = {
  email: process.env.ADMIN_E2E_EMAIL ?? 'admin@shiyuan.local',
  password: process.env.ADMIN_E2E_PASSWORD ?? 'Admin123!',
  secondaryCode: process.env.ADMIN_E2E_2FA,
};

export async function requestAdminCode(request: APIRequestContext, email: string) {
  const response = await request.post(`${API_URL}/api/auth/admin-verification-code`, {
    data: { email },
  });
  if (!response.ok()) return null;
  const payload = (await response.json()) as { devCode?: string | null };
  return payload.devCode ?? null;
}

export async function loginAdmin(page: Page) {
  await page.goto('/login');
  await page.getByLabel('管理员邮箱').fill(ADMIN_CREDENTIALS.email);
  await page.getByLabel('密码', { exact: true }).fill(ADMIN_CREDENTIALS.password);
  const secondaryCode = ADMIN_CREDENTIALS.secondaryCode ?? await requestAdminCode(page.request, ADMIN_CREDENTIALS.email);
  expect(secondaryCode, 'admin email verification code must be available').toBeTruthy();
  await page.getByLabel('邮箱二次验证码').fill(secondaryCode!);
  await page.getByRole('button', { name: '登录后台' }).click();
  await expect(page.getByRole('heading', { name: '经营概览' })).toBeVisible();
}

export async function apiLogin(
  request: APIRequestContext,
  email: string,
  password: string,
  secondaryCode?: string,
) {
  let response = await request.post(`${API_URL}/api/auth/admin-login`, {
    data: { email, password, secondaryCode },
  });
  if (!response.ok() && !secondaryCode) {
    const code = await requestAdminCode(request, email);
    if (code) {
      response = await request.post(`${API_URL}/api/auth/admin-login`, {
        data: { email, password, secondaryCode: code },
      });
    }
  }
  expect(response.ok(), `login failed for ${email}: ${await response.text()}`).toBeTruthy();
  return response.json() as Promise<{ token: string; user: { id: number; name: string; email: string } }>;
}

export async function adminToken(request: APIRequestContext) {
  const code = ADMIN_CREDENTIALS.secondaryCode ?? await requestAdminCode(request, ADMIN_CREDENTIALS.email);
  expect(code, 'admin email verification code must be available').toBeTruthy();
  return (await apiLogin(request, ADMIN_CREDENTIALS.email, ADMIN_CREDENTIALS.password, code!)).token;
}

export async function registerUser(
  request: APIRequestContext,
  name: string,
  email: string,
  password = 'Demo123!',
) {
  const codeResponse = await request.post(`${API_URL}/api/auth/verification-code`, {
    data: { email, purpose: 'register' },
  });
  expect(codeResponse.ok(), `verification code failed: ${await codeResponse.text()}`).toBeTruthy();
  const payload = (await codeResponse.json()) as { devCode?: string | null };
  expect(payload.devCode, 'RevealCode must be enabled for E2E').toBeTruthy();

  const registerResponse = await request.post(`${API_URL}/api/auth/register`, {
    data: {
      name,
      email,
      password,
      verificationCode: payload.devCode,
      acceptedTerms: true,
    },
  });
  expect(registerResponse.ok(), `register failed: ${await registerResponse.text()}`).toBeTruthy();
  return registerResponse.json() as Promise<{ token: string; user: { id: number; name: string; email: string } }>;
}

export async function adminApi(
  request: APIRequestContext,
  token: string,
  method: 'get' | 'post' | 'put' | 'delete',
  path: string,
  data?: unknown,
) {
  const response = await request[method](`${API_URL}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
    data,
  });
  return response;
}
