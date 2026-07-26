import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

const TEST_INSPECTOR_NAME = 'Error Test User';

async function stubLocalApis(page: Page): Promise<void> {
  await page.route('**/health', route => route.fulfill({ status: 200, body: '' }));
  await page.route('**/api/**', async route => {
    const request = route.request();
    const pathname = new URL(request.url()).pathname;

    if (pathname === '/api/csrf-token') {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ csrfToken: 'local-storage-test-token', expiresIn: 300_000 }),
      });
      return;
    }

    if (pathname === '/api/custodial-notes' && request.method() === 'POST') {
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ success: true, data: { id: 1 } }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: [] }),
    });
  });
}

async function openNotesForm(page: Page): Promise<void> {
  await page.goto('/custodial-notes');
  await expect(page.getByRole('heading', { name: 'Submit Custodial Note' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: /Inspector Name/ })).toBeVisible();
}

async function fillDraft(page: Page): Promise<void> {
  await page.getByRole('textbox', { name: /Inspector Name/ }).fill(TEST_INSPECTOR_NAME);
  await page.getByRole('combobox', { name: 'Select school' }).click();
  await page.getByRole('option', { name: 'Main Campus', exact: true }).click();
  await page.locator('#location').fill('Local Fixture Hall');
}

test.describe('LocalStorage error handling', () => {
  test.beforeEach(async ({ page }) => {
    await stubLocalApis(page);
  });

  test('restores a locally saved draft after reload', async ({ page }) => {
    await openNotesForm(page);
    await fillDraft(page);

    await expect
      .poll(() => page.evaluate(() => localStorage.getItem('custodialNotesDraft')), { timeout: 5_000 })
      .not.toBeNull();

    await page.reload();
    await expect(page.getByRole('textbox', { name: /Inspector Name/ })).toHaveValue(TEST_INSPECTOR_NAME);
    await expect(page.locator('#location')).toHaveValue('Local Fixture Hall');
    await expect(page.getByText('Draft Restored', { exact: true })).toBeVisible();
  });

  test('keeps the form usable when localStorage access throws SecurityError', async ({ page }) => {
    const warnings: string[] = [];
    page.on('console', message => {
      if (message.type() === 'warning') warnings.push(message.text());
    });
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        configurable: true,
        get() {
          throw new DOMException('localStorage access denied', 'SecurityError');
        },
      });
    });

    await openNotesForm(page);
    await page.getByRole('textbox', { name: /Inspector Name/ }).fill(TEST_INSPECTOR_NAME);

    await expect(page.getByRole('textbox', { name: /Inspector Name/ })).toHaveValue(TEST_INSPECTOR_NAME);
    await expect(page.getByRole('heading', { name: 'Something Went Wrong' })).toHaveCount(0);
    await expect.poll(() => warnings.some(message => message.includes('in-memory fallback'))).toBe(true);
  });

  test('falls back to memory when saving a draft exceeds quota', async ({ page }) => {
    const warnings: string[] = [];
    page.on('console', message => {
      if (message.type() === 'warning' || message.type() === 'error') warnings.push(message.text());
    });
    await page.addInitScript(() => {
      const originalSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function setItem(key: string, value: string) {
        if (key === 'custodialNotesDraft') {
          throw new DOMException('Storage quota exceeded', 'QuotaExceededError');
        }
        return originalSetItem.call(this, key, value);
      };
    });

    await openNotesForm(page);
    await page.getByRole('textbox', { name: /Inspector Name/ }).fill(TEST_INSPECTOR_NAME);

    await expect.poll(() => warnings.some(message => message.includes('Storage quota exceeded')), {
      timeout: 5_000,
    }).toBe(true);
    await expect(page.getByRole('textbox', { name: /Inspector Name/ })).toHaveValue(TEST_INSPECTOR_NAME);
    await expect(page.getByRole('heading', { name: 'Something Went Wrong' })).toHaveCount(0);
  });

  test('shows an 80 percent storage warning', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'storage', {
        configurable: true,
        value: { estimate: async () => ({ usage: 80, quota: 100 }) },
      });
    });

    await openNotesForm(page);
    const notification = page.getByText('⚡ Storage Warning', { exact: true }).locator('..');
    await expect(notification).toBeVisible();
    await expect(notification).toContainText(/80\.0% full/);
  });

  test('shows a 95 percent critical storage warning', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'storage', {
        configurable: true,
        value: { estimate: async () => ({ usage: 95, quota: 100 }) },
      });
    });

    await openNotesForm(page);
    const notification = page.getByText('⚠️ Storage Almost Full', { exact: true }).locator('..');
    await expect(notification).toBeVisible();
    await expect(notification).toContainText(/nearly full \(95\.0% used\)/);
  });

  test('in-memory fallback does not claim persistence after reload', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        configurable: true,
        get() {
          throw new DOMException('localStorage access denied', 'SecurityError');
        },
      });
    });

    await openNotesForm(page);
    await page.getByRole('textbox', { name: /Inspector Name/ }).fill(TEST_INSPECTOR_NAME);
    await expect(page.getByRole('textbox', { name: /Inspector Name/ })).toHaveValue(TEST_INSPECTOR_NAME);

    await page.reload();
    await expect(page.getByRole('textbox', { name: /Inspector Name/ })).toHaveValue('');
    await expect(page.getByText('Draft Restored')).toHaveCount(0);
  });
});
