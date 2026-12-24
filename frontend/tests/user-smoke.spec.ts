import { expect, test } from '@playwright/test';

test('@user homepage has no horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');

  const hasOverflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);

  expect(hasOverflow).toBe(false);
});


test('@user home renders catalogue and primary navigation', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');

  await expect(page.locator('.mobile-shell__brand')).toContainText('拾源');
  const heading = page.getByRole('heading', { level: 1 });
  await expect(heading).toBeVisible();
  expect((await heading.innerText()).trim().length).toBeGreaterThan(0);
  await expect(page.getByRole('link', { name: /货源/ }).first()).toBeVisible();
});

test('@user search returns real API results', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/search?q=%E6%BA%90%E7%A0%81');

  const results = page.getByRole('list', { name: '资源搜索结果' });
  await expect(results).toBeVisible();
  await expect(results.getByRole('listitem').first()).toBeVisible();
});

test('@user resource detail shows purchase CTA', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/resources/stardust-wuxia-mobile');

  await expect(page.getByRole('heading', { name: '星尘武侠手游整站方案' })).toBeVisible();
  await expect(page.getByRole('region', { name: '资源购买操作' })).toBeVisible();
});


test('@user site title uses 拾源 branding', async ({ page }) => {
  await page.goto('/');
  await expect.poll(() => page.title(), { timeout: 20_000 }).toContain('拾源');
  await expect.poll(() => page.title()).not.toContain('源仓');
});

test('@user home pagination asks the backend for page 2', async ({ page }) => {
  await page.goto('/');

  const next = page.getByRole('button', { name: '下一页' });
  await expect(next).toBeEnabled();

  const [response] = await Promise.all([
    page.waitForResponse((item) => item.url().includes('/api/resources') && item.url().includes('page=2')),
    next.click(),
  ]);

  expect(response.status()).toBe(200);
  await expect(page.getByRole('heading', { name: '编辑精选' })).toBeVisible();
  await expect(page.getByRole('button', { name: '首页' })).toBeEnabled();
  await expect(page.getByRole('button', { name: '末页' })).toBeEnabled();

  const [firstPageResponse] = await Promise.all([
    page.waitForResponse((item) => item.url().includes('/api/resources') && item.url().includes('page=1')),
    page.getByRole('button', { name: '首页' }).click(),
  ]);
  expect(firstPageResponse.status()).toBe(200);
  await expect(page.locator('.catalog-pager span')).toHaveText(/^1 \//);
  await expect(page.getByRole('heading', { name: '编辑精选' })).toBeVisible();
});

test('@user legal links open in the same window', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: '注册账号' }).click();
  await page.getByRole('link', { name: '《用户协议》' }).click();
  await expect(page).toHaveURL(/\/legal\/terms$/);
  await expect(page.getByRole('heading', { name: '用户协议' })).toBeVisible();
});


test('@user mobile long press cannot select or copy UI text', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/login');
  await page.getByLabel('邮箱').waitFor();

  const result = await page.evaluate(() => {
    const input = document.querySelector('input');
    const bodySelect = getComputedStyle(document.body).userSelect;
    const inputSelect = input ? getComputedStyle(input).userSelect : null;
    const documentContextAllowed = document.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    const inputContextAllowed = input?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    const documentSelectAllowed = document.dispatchEvent(new Event('selectstart', { bubbles: true, cancelable: true }));
    return { bodySelect, inputSelect, documentContextAllowed, inputContextAllowed, documentSelectAllowed };
  });

  expect(result.bodySelect).toBe('none');
  expect(result.documentContextAllowed).toBe(false);
  expect(result.inputContextAllowed).toBe(true);
  expect(result.documentSelectAllowed).toBe(false);
});
