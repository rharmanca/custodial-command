import { expect, test } from '@playwright/test';

test.describe.configure({ mode: 'serial' });
test.use({ serviceWorkers: 'block', viewport: { width: 375, height: 812 } });

const TINY_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';

function tinyPngFixture(name = 'capture.png') {
  return {
    name,
    mimeType: 'image/png',
    buffer: Buffer.from(TINY_PNG_BASE64, 'base64'),
  };
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.clear();
    Object.defineProperty(window.navigator, 'onLine', {
      configurable: true,
      get: () => true,
    });
  });

  await page.route('**/health', async (route) => {
    await route.fulfill({ status: 200, body: '' });
  });

  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());

    if (url.pathname.endsWith('/api/csrf-token')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ csrfToken: 'quick-capture-test-token', expiresIn: 300000 }),
      });
      return;
    }

    if (url.pathname.endsWith('/api/inspections/quick-capture') && request.method() === 'POST') {
      await route.fulfill({ status: 201, contentType: 'application/json', body: '{}' });
      return;
    }

    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) });
  });
});

async function openQuickCapture(page: import('@playwright/test').Page) {
  await page.goto('/quick-capture');
  await expect(page.getByRole('heading', { name: 'Quick Capture' })).toBeVisible();
}

async function waitForPhotoProcessing(page: import('@playwright/test').Page) {
  const processingStatus = page.getByText('Processing photos...', { exact: true });
  await expect(processingStatus).toBeVisible();
  await expect(processingStatus).toBeHidden({ timeout: 30_000 });
}

async function completeCaptureExceptInspector(page: import('@playwright/test').Page) {
  await page.getByRole('combobox', { name: 'Select school' }).click();
  await page.getByRole('option', { name: 'Main Campus' }).click();
  await page.getByRole('button', { name: 'Hallway', exact: true }).click();
  await page.locator('input[type="file"]').setInputFiles(tinyPngFixture());
  await waitForPhotoProcessing(page);
  await expect(page.getByText('1 photo selected', { exact: true })).toBeVisible();
}

test.describe('Quick Capture', () => {
  test('renders the required remembered Inspector Name field and keeps Save disabled initially', async ({ page }) => {
    await openQuickCapture(page);

    const inspector = page.getByRole('textbox', { name: 'Inspector Name' });
    await expect(inspector).toBeVisible();
    await expect(inspector).toHaveAttribute('required', '');
    await expect(page.getByRole('button', { name: 'Save Quick Capture' })).toBeDisabled();
    await expect(page.getByText('Take Photo')).toBeVisible();
    await expect(page.getByLabel('Go back')).toBeVisible();
  });

  test('shows school and location controls and toggles a location preset', async ({ page }) => {
    await openQuickCapture(page);

    await expect(page.getByRole('combobox', { name: 'Select school' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Hallway', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Restroom', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Classroom', exact: true })).toBeVisible();

    const hallway = page.getByRole('button', { name: 'Hallway', exact: true });
    await hallway.click();
    await expect(hallway).toHaveAttribute('aria-pressed', 'true');
    await hallway.click();
    await expect(hallway).toHaveAttribute('aria-pressed', 'false');
  });

  test('schedule query prefills Quick Capture and survives reload', async ({ page }) => {
    await page.goto('/quick-capture?school=main-campus&location=Main+Hall&scheduleId=12');

    await expect(page.getByRole('combobox', { name: 'Select school' })).toContainText('Main Campus');
    const scheduledLocation = page.getByRole('button', { name: 'Scheduled location: Main Hall', exact: true });
    await expect(scheduledLocation).toBeVisible();
    await expect(scheduledLocation).toHaveAttribute('aria-pressed', 'true');

    await page.reload();
    await expect(page).toHaveURL(/\/quick-capture\?school=main-campus&location=Main\+Hall&scheduleId=12$/);
    await expect(scheduledLocation).toHaveAttribute('aria-pressed', 'true');
  });

  test('clears schedule context after a successful submission', async ({ page }) => {
    let submittedBody: Record<string, unknown> | undefined;
    await page.route('**/api/inspections/quick-capture', async (route) => {
      submittedBody = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({ status: 201, contentType: 'application/json', body: '{}' });
    });

    await page.goto('/quick-capture?school=main-campus&location=Main+Hall&scheduleId=12');
    await page.getByRole('textbox', { name: 'Inspector Name' }).fill('Browser Inspector');
    await page.locator('input[type="file"]').setInputFiles(tinyPngFixture());
    await waitForPhotoProcessing(page);
    await expect(page.getByRole('button', { name: 'Save Quick Capture' })).toBeEnabled();

    await page.getByRole('button', { name: 'Save Quick Capture' }).click();
    await expect(page.getByRole('heading', { name: 'Capture Saved!' })).toBeVisible();
    await expect(page).toHaveURL(/\/quick-capture$/);
    expect(submittedBody).toMatchObject({ scheduleId: 12 });

    await page.getByRole('button', { name: 'Capture Another' }).click();
    await expect(page.getByRole('heading', { name: 'Quick Capture' })).toBeVisible();
    await expect(page.getByRole('button', { name: /Scheduled location:/ })).toHaveCount(0);
  });

  test('keeps Save disabled when every other required field is complete but Inspector Name is blank', async ({ page }) => {
    await openQuickCapture(page);
    await completeCaptureExceptInspector(page);

    await expect(page.getByRole('button', { name: 'Save Quick Capture' })).toBeDisabled();
  });

  test('trims and submits Inspector Name through the mocked online API', async ({ page }) => {
    await openQuickCapture(page);

    const inspector = page.getByRole('textbox', { name: 'Inspector Name' });
    await inspector.fill('  Browser Inspector  ');
    await inspector.blur();
    await expect.poll(() => page.evaluate(() => localStorage.getItem('inspectorName'))).toBe('Browser Inspector');

    await completeCaptureExceptInspector(page);
    const saveButton = page.getByRole('button', { name: 'Save Quick Capture' });
    await expect(saveButton).toBeEnabled();

    let submittedBody: Record<string, unknown> | undefined;
    await page.route('**/api/inspections/quick-capture', async (route) => {
      submittedBody = route.request().postDataJSON() as Record<string, unknown>;
      await route.fulfill({ status: 201, contentType: 'application/json', body: '{}' });
    });

    await saveButton.click();
    await expect(page.getByRole('heading', { name: 'Capture Saved!' })).toBeVisible();
    expect(submittedBody).toMatchObject({
      inspectorName: 'Browser Inspector',
      school: 'main-campus',
      captureLocation: 'Hallway',
    });
    await expect.poll(() => page.evaluate(() => localStorage.getItem('inspectorName'))).toBe('Browser Inspector');
  });

  test('shows a clear error for an invalid file and keeps valid files in order', async ({ page }) => {
    test.slow();
    await openQuickCapture(page);

    await page.locator('input[type="file"]').setInputFiles([
      tinyPngFixture('accepted.png'),
      { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('notes') },
    ]);

    await waitForPhotoProcessing(page);
    await expect(page.getByText('1 photo selected', { exact: true })).toBeVisible();
    await expect(page.getByRole('alert')).toContainText('notes.txt is not an image');
  });

  test('accepts more than five photos without an artificial count limit', async ({ page }) => {
    await openQuickCapture(page);

    await page.locator('input[type="file"]').setInputFiles(
      Array.from({ length: 6 }, (_, index) => tinyPngFixture(`capture-${index + 1}.png`)),
    );

    await waitForPhotoProcessing(page);
    await expect(page.getByText('6 photos selected', { exact: true })).toBeVisible();
    await expect(page.getByRole('alert')).toHaveCount(0);
  });

  test('allows removing a photo and adding a replacement on a 375px viewport', async ({ page }) => {
    await openQuickCapture(page);
    const input = page.locator('input[type="file"]');

    await input.setInputFiles(tinyPngFixture('first.png'));
    await waitForPhotoProcessing(page);
    await expect(page.getByText('1 photo selected', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Remove photo 1' }).click();
    await expect(page.getByText('0 photos selected', { exact: true })).toBeVisible();

    await input.setInputFiles(tinyPngFixture('replacement.png'));
    await waitForPhotoProcessing(page);
    await expect(page.getByText('1 photo selected', { exact: true })).toBeVisible();
  });
});