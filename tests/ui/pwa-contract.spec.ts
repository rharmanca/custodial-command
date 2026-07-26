import { expect, test } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

const INSTALLED_MESSAGE =
  'App installed. Previously viewed pages and saved drafts may remain available without a connection.';
const OFFLINE_MESSAGE =
  'You are offline. Keep this draft open; reconnect before submitting.';
const QUICK_CAPTURE_OFFLINE_MESSAGE =
  'You are offline. This draft is not saved. Keep this draft open; reconnect before submitting.';

const manifestShortcuts = [
  { name: 'Quick Capture', url: '/quick-capture' },
  { name: 'New Inspection', url: '/custodial-inspection' },
  { name: 'View Reports', url: '/inspection-data' },
] as const;

const shortcutPages = [
  { url: '/quick-capture', heading: 'Quick Capture', title: 'Quick Capture' },
  { url: '/custodial-inspection', heading: /submit inspection/i, title: 'Custodial Inspection' },
  { url: '/inspection-data', heading: /enhanced data & reports/i, title: 'Inspection Data' },
] as const;

const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

function tinyPngFixture() {
  return {
    name: 'capture.png',
    mimeType: 'image/png',
    buffer: Buffer.from(TINY_PNG_BASE64, 'base64'),
  };
}

async function waitForControlledServiceWorker(page: import('@playwright/test').Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });

  const hasController = await page.evaluate(() => Boolean(navigator.serviceWorker.controller));
  if (!hasController) {
    await page.reload();
  }

  await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
}

async function readOfflineFormState(page: import('@playwright/test').Page) {
  return page.evaluate(async () => {
    const databaseInfo = (await indexedDB.databases()).find(
      ({ name }) => name === 'CustodialCommandOffline',
    );

    if (!databaseInfo) {
      return { databaseExists: false, formCount: 0 };
    }

    return new Promise<{ databaseExists: boolean; formCount: number }>((resolve) => {
      const request = indexedDB.open('CustodialCommandOffline');
      request.onerror = () => resolve({ databaseExists: true, formCount: 0 });
      request.onsuccess = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains('offline-forms')) {
          database.close();
          resolve({ databaseExists: true, formCount: 0 });
          return;
        }

        const countRequest = database
          .transaction('offline-forms', 'readonly')
          .objectStore('offline-forms')
          .count();
        countRequest.onerror = () => {
          database.close();
          resolve({ databaseExists: true, formCount: 0 });
        };
        countRequest.onsuccess = () => {
          database.close();
          resolve({ databaseExists: true, formCount: countRequest.result });
        };
      };
    });
  });
}

test.beforeEach(async ({ page }) => {
  await page.route('**/health', async (route) => {
    await route.fulfill({ status: 200, body: '' });
  });

  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/inspections/pending') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: [],
          pagination: {
            page: 1,
            limit: Number(url.searchParams.get('limit') ?? 100),
            totalCount: 0,
            totalRecords: 0,
            totalPages: 0,
            hasNextPage: false,
            hasPreviousPage: false,
          },
        }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([]),
    });
  });

  await page.goto('/manifest.json');
  await page.evaluate(() => localStorage.clear());
});

test('manifest shortcuts are exact', async ({ request }) => {
  const response = await request.get('/manifest.json');
  expect(response.ok()).toBeTruthy();
  const manifest = await response.json() as {
    icons: Array<{ src: string; type: string }>;
    screenshots?: Array<{ src: string }>;
    shortcuts: Array<{ name: string; url: string }>;
  };

  expect(manifest.screenshots ?? []).toEqual([]);
  expect(manifest.shortcuts.map(({ name, url }) => ({ name, url }))).toEqual(manifestShortcuts);

  for (const icon of manifest.icons) {
    const iconResponse = await request.get(icon.src);
    expect(iconResponse.ok()).toBeTruthy();
    expect(iconResponse.headers()['content-type']).toContain(icon.type);
    expect(await iconResponse.text()).toContain('<svg');
  }
});

test('manifest shortcut URLs resolve to canonical pages and titles', async ({ page }) => {
  for (const shortcutPage of shortcutPages) {
    await page.goto(shortcutPage.url);
    await expect(page.getByRole('heading', { name: shortcutPage.heading }).first()).toBeVisible();
    await expect(page).toHaveTitle(`${shortcutPage.title} | Custodial Command`);
    await expect(page.getByRole('heading', { name: /404 page not found/i })).toHaveCount(0);
  }
});

test('installed mode displays the installed wording contract', async ({ page }) => {
  await page.addInitScript(() => {
    const originalMatchMedia = window.matchMedia.bind(window);
    window.matchMedia = (query: string) => {
      if (query === '(display-mode: standalone)') {
        return {
          matches: true,
          media: query,
          onchange: null,
          addListener: () => undefined,
          removeListener: () => undefined,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
          dispatchEvent: () => false,
        };
      }

      return originalMatchMedia(query);
    };
  });

  await page.goto('/');
  await expect(page.getByText(INSTALLED_MESSAGE, { exact: true })).toHaveCount(1);
  await expect(page.getByText(INSTALLED_MESSAGE, { exact: true })).toBeVisible();
});

test('offline Quick Capture uses truthful shared messaging and keeps Save disabled', async ({ page }) => {
  await page.goto('/quick-capture');
  await expect(page.getByRole('heading', { name: 'Quick Capture' })).toBeVisible();

  await page.getByRole('textbox', { name: 'Inspector Name' }).fill('Offline Test Inspector');
  await page.getByRole('combobox', { name: 'Select school' }).click();
  await page.getByRole('option', { name: 'Main Campus' }).click();
  await page.getByRole('button', { name: 'Hallway', exact: true }).click();
  await page.locator('input[type="file"]').setInputFiles(tinyPngFixture());
  await expect(page.getByText('1 photo selected', { exact: true })).toBeVisible();

  const saveButton = page.getByRole('button', { name: 'Save Quick Capture' });
  await expect(saveButton).toBeEnabled();

  await page.context().setOffline(true);

  await expect(page.getByRole('status', { name: 'Network status: Offline' }).first()).toBeVisible();
  await expect(page.locator('[role="banner"]').getByText(OFFLINE_MESSAGE, { exact: true })).toBeVisible();
  await expect(page.getByText(QUICK_CAPTURE_OFFLINE_MESSAGE, { exact: true })).toBeVisible();
  await expect(page.getByText(/not saved/i).first()).toBeVisible();
  await expect(page.getByText(/reconnect before submitting/i).first()).toBeVisible();
  await expect(saveButton).toBeDisabled();
});

test('active dashboard and Quick Capture surfaces do not overclaim offline behavior', async ({ page }) => {
  await page.addInitScript(() => {
    const originalMatchMedia = window.matchMedia.bind(window);
    window.matchMedia = (query: string) => {
      if (query === '(display-mode: standalone)') {
        return {
          matches: true,
          media: query,
          onchange: null,
          addListener: () => undefined,
          removeListener: () => undefined,
          addEventListener: () => undefined,
          removeEventListener: () => undefined,
          dispatchEvent: () => false,
        };
      }

      return originalMatchMedia(query);
    };
  });

  await page.goto('/');
  await expect(page.getByText('Running as Installed App', { exact: true })).toBeVisible();
  await expect(page.locator('body')).not.toContainText(/works offline|complete offline functionality|offline-ready/i);

  await page.goto('/quick-capture');
  await expect(page.getByRole('heading', { name: 'Quick Capture' })).toBeVisible();
  await expect(page.locator('body')).not.toContainText(/works offline|complete offline functionality|offline-ready/i);
});

test('app version updates preserve stored draft/photo caches and remove only stale shell caches', async ({ page }) => {
  await page.goto('/manifest.json');
  await page.evaluate(async () => {
    localStorage.setItem('app-version', 'v5.1');
    const storedResponse = new Response('preserve me');
    await Promise.all([
      caches.open('offline-forms-cache').then(cache => cache.put('/draft-fixture', storedResponse.clone())),
      caches.open('custodial-photos-v1').then(cache => cache.put('/photo-fixture', storedResponse.clone())),
      caches.open('custodial-command-v5.1').then(cache => cache.put('/stale-shell', storedResponse.clone())),
    ]);
  });

  await page.goto('/');
  await expect.poll(() => page.evaluate(() => localStorage.getItem('app-version'))).toBe('v5.2');
  await expect.poll(() => page.evaluate(() => caches.keys())).toEqual(
    expect.arrayContaining(['offline-forms-cache', 'custodial-photos-v1']),
  );
  await expect.poll(() => page.evaluate(() => caches.keys())).not.toContain('custodial-command-v5.1');
  await expect.poll(() => page.evaluate(async () => ({
    draft: Boolean(await caches.match('/draft-fixture')),
    photo: Boolean(await caches.match('/photo-fixture')),
  }))).toEqual({ draft: true, photo: true });
});

test.describe('service-worker-enabled', () => {
  test.use({ serviceWorkers: 'allow' });

  test('cold install caches loaded app assets before an offline relaunch', async ({ page, context }) => {
    await page.goto('/');
    await page.evaluate(async () => navigator.serviceWorker.ready);
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
    await page.waitForFunction(async () => {
      const resourceUrls = performance
        .getEntriesByType('resource')
        .filter((entry): entry is PerformanceResourceTiming => entry instanceof PerformanceResourceTiming)
        .filter(entry => ['script', 'link', 'css', 'font'].includes(entry.initiatorType))
        .map(entry => entry.name)
        .filter(url => new URL(url).origin === window.location.origin);
      if (resourceUrls.length === 0) return false;

      const cache = await caches.open('custodial-command-v5.2');
      const cachedResponses = await Promise.all(resourceUrls.map(url => cache.match(url)));
      return cachedResponses.every(Boolean);
    });

    const cdp = await context.newCDPSession(page);
    await cdp.send('Network.clearBrowserCache');

    try {
      await page.context().setOffline(true);
      await page.reload();

      await expect(page.locator('#capture-heading')).toBeVisible();
      await expect(page.getByRole('status', { name: 'Network status: Offline' })).toBeVisible();
      await expect(page.getByText(OFFLINE_MESSAGE, { exact: true })).toBeVisible();
    } finally {
      await page.context().setOffline(false);
    }
  });

  test('does not queue an offline Quick Capture JSON POST', async ({ page }) => {
    await page.goto('/quick-capture');
    await expect(page.getByRole('heading', { name: 'Quick Capture' })).toBeVisible();

    await waitForControlledServiceWorker(page);
    await expect(page.getByRole('heading', { name: 'Quick Capture' })).toBeVisible();
    const formStateBeforePost = await readOfflineFormState(page);
    await page.unroute('**/api/**');

    try {
      await page.context().setOffline(true);
      const postResult = await page.evaluate(async () => {
        try {
          const response = await fetch('/api/inspections/quick-capture', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              school: 'main-campus',
              captureLocation: 'Hallway',
              inspectorName: 'Offline Contract Test',
              images: ['data:image/png;base64,AAAA'],
            }),
          });

          return {
            outcome: 'response' as const,
            status: response.status,
            body: await response.text(),
          };
        } catch (error) {
          return {
            outcome: 'rejected' as const,
            errorName: error instanceof Error ? error.name : 'unknown',
            errorMessage: error instanceof Error ? error.message : String(error),
          };
        }
      });

      expect(postResult.outcome).toBe('rejected');
      const formStateAfterPost = await readOfflineFormState(page);
      expect(formStateAfterPost).toEqual(formStateBeforePost);
    } finally {
      await page.context().setOffline(false);
    }
  });
});
