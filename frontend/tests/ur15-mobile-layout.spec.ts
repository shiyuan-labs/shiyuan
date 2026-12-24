import { expect, test } from '@playwright/test';

const MOBILE = { width: 390, height: 844 };

async function checkNoOverflow(page: any, url: string, label: string) {
  await page.setViewportSize(MOBILE);
  await page.goto(url);
  await page.waitForLoadState('networkidle');

  const result = await page.evaluate(() => {
    const doc = document.documentElement;
    const offenders = Array.from(document.querySelectorAll<HTMLElement>('*'))
      .map((element) => {
        const rect = element.getBoundingClientRect();
        return { element, rect };
      })
      .filter(({ rect }) => rect.width > 0 && (rect.right > doc.clientWidth + 0.5 || rect.left < -0.5))
      .slice(0, 20)
      .map(({ element, rect }) => `${element.tagName}.${String(element.className).replace(/\s+/g, '.').slice(0, 80)}[${Math.round(rect.left)},${Math.round(rect.right)}]`);
    return { scrollWidth: doc.scrollWidth, clientWidth: doc.clientWidth, overflowing: doc.scrollWidth > doc.clientWidth, offenders };
  });
  expect(
    result.overflowing,
    `${label}: scrollWidth=${result.scrollWidth} > clientWidth=${result.clientWidth}; offenders=${result.offenders.join(' | ') || 'none'}`,
  ).toBe(false);
}

test.describe('@user UR15 mobile layout regression', () => {
  test('UR15.1 dashboard orders tab has no horizontal overflow', async ({ page }) => {
    await checkNoOverflow(page, '/dashboard?tab=orders', 'dashboard-orders');
  });

  test('UR15.2 bundle detail page has no horizontal overflow', async ({ page }) => {
    await checkNoOverflow(page, '/bundles/starter-toolkit', 'bundle-detail');
  });

  test('UR15.3 resource detail page has no horizontal overflow', async ({ page }) => {
    await checkNoOverflow(page, '/resources/stardust-wuxia-mobile', 'resource-detail');
  });

  test('UR15.4 vip page has no horizontal overflow', async ({ page }) => {
    await checkNoOverflow(page, '/vip', 'vip');
  });

  test('UR15.5 recharge page has no horizontal overflow', async ({ page }) => {
    await checkNoOverflow(page, '/recharge', 'recharge');
  });

  test('UR15.6 form inputs have minimum touch target height 44px', async ({ page }) => {
    await page.setViewportSize(MOBILE);
    await page.goto('/dashboard?tab=tickets');
    await page.waitForLoadState('networkidle');

    const result = await page.evaluate(() => {
      const inputs = document.querySelectorAll('input, select, textarea');
      const failures: string[] = [];
      inputs.forEach((el) => {
        const rect = el.getBoundingClientRect();
        if (rect.height < 44 && rect.height > 0) {
          failures.push((el as HTMLElement).tagName + '#' + ((el as HTMLElement).id || '?') + '=' + Math.round(rect.height) + 'px');
        }
      });
      return { ok: failures.length === 0, failures };
    });
    expect(result.ok, 'Inputs too small: ' + result.failures.join(', ')).toBe(true);
  });
});
