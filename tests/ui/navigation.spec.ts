import { expect, test } from '@playwright/test';

const pageCases = [
  ['/quick-capture', 'Quick Capture'],
  ['/custodial-inspection', /inspection/i],
  ['/inspection-data', /data/i],
  ['/rating-criteria', /rating criteria/i],
] as const;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

for (const [path, heading] of pageCases) {
  test(`direct load and reload preserve ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: heading }).first()).toBeVisible();

    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page).toHaveURL(new RegExp(`${escapeRegExp(path)}$`));
    await expect(page.getByRole('heading', { name: heading }).first()).toBeVisible({
      timeout: 30000,
    });
  });
}

test('Back and Forward restore visible pages', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Quick Capture', exact: true }).click();
  await expect(page).toHaveURL(/\/quick-capture$/);

  await page.goBack();
  await expect(page.locator('#capture-heading')).toBeVisible();

  await page.goForward();
  await expect(page.getByRole('heading', { name: 'Quick Capture' })).toBeVisible();
});

test('navigation moves focus to main content and updates title', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#main-content')).toBeFocused();
  await expect(page).toHaveTitle(/Home.*Custodial Command/i);

  await page.getByRole('button', { name: 'Quick Capture', exact: true }).click();
  await expect(page.locator('#main-content')).toBeFocused();
  await expect(page).toHaveTitle(/Quick Capture.*Custodial Command/i);

  await page.goBack();
  await expect(page.locator('#main-content')).toBeFocused();
  await expect(page).toHaveTitle(/Home.*Custodial Command/i);

  await page.goForward();
  await expect(page.locator('#main-content')).toBeFocused();
  await expect(page).toHaveTitle(/Quick Capture.*Custodial Command/i);
});

test('unknown paths render the not-found page', async ({ page }) => {
  await page.goto('/not-real');
  await expect(page.getByRole('heading', { name: /404 page not found/i })).toBeVisible();
});
