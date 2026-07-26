import { expect, test } from '@playwright/test';

const READ_ONLY_PUBLIC_PAGES = [
  { path: '/', heading: /^Capture$/ },
  { path: '/quick-capture', heading: /^Quick Capture$/ },
  { path: '/rating-criteria', heading: /^Rating Criteria Reference$/ },
] as const;

test.describe('@smoke read-only application health', () => {
  test('health endpoint reports a connected target application', async ({ request }) => {
    // The full local matrix legitimately exceeds the public 100/15m health
    // budget. Exercise the endpoint as the Railway health monitor does so
    // earlier projects cannot make later browser smoke checks order-dependent.
    const response = await request.get('/health', {
      headers: { 'x-railway-service-id': 'playwright-read-only-health-check' },
    });

    expect(response.ok()).toBe(true);
    await expect(response.json()).resolves.toMatchObject({
      status: 'ok',
      database: 'connected',
    });
  });

  test('root and representative public pages load without mutation', async ({ page }) => {
    for (const pageCase of READ_ONLY_PUBLIC_PAGES) {
      const response = await page.goto(pageCase.path);

      expect(response?.ok(), `${pageCase.path} should return a successful document`).toBe(true);
      await expect(page.getByRole('heading', { name: pageCase.heading })).toBeVisible();
    }
  });

  test('dashboard routing reaches Quick Capture and rejects an unsupported photo without submitting', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Quick Capture', exact: true }).click();

    await expect(page).toHaveURL(/\/quick-capture$/);
    await expect(page.getByRole('heading', { name: 'Quick Capture', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Save Quick Capture' })).toBeDisabled();

    await page.locator('input[type="file"]').setInputFiles({
      name: 'unsupported.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('not an image'),
    });

    await expect(page.getByRole('alert')).toContainText('unsupported.txt is not an image');
    await expect(page.getByRole('button', { name: 'Save Quick Capture' })).toBeDisabled();
  });

  test('manifest and service worker assets are readable', async ({ request }) => {
    const manifestResponse = await request.get('/manifest.json');
    const serviceWorkerResponse = await request.get('/sw.js');

    expect(manifestResponse.ok()).toBe(true);
    await expect(manifestResponse.json()).resolves.toMatchObject({
      name: expect.any(String),
      start_url: '/',
    });
    expect(serviceWorkerResponse.ok()).toBe(true);
    expect(await serviceWorkerResponse.text()).toContain('addEventListener');
  });
});
