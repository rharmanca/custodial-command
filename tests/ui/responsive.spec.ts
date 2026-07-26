import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

const PAGE_CASES = [
  { name: 'Dashboard', path: '/', heading: 'Capture' },
  { name: 'Quick Capture', path: '/quick-capture', heading: 'Quick Capture' },
  { name: 'Inspection Data', path: '/inspection-data', heading: 'Enhanced Data & Reports' },
  { name: 'Rating Criteria', path: '/rating-criteria', heading: /Rating Criteria/i },
  { name: 'Scores Dashboard', path: '/scores-dashboard', heading: 'Building Scores Dashboard' },
] as const;

async function mockResponsiveApis(page: Page): Promise<void> {
  // Playwright evaluates matching routes in reverse registration order, so register the
  // generic fallback first and the schema-specific responses afterwards.
  await page.route('**/api/**', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify([]) }),
  );
  await page.route('**/api/inspections/pending**', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: [],
        pagination: { currentPage: 1, totalPages: 0, totalCount: 0, totalRecords: 0, limit: 3 },
      }),
    }),
  );
  await page.route('**/api/schedules/today', route =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: [] }),
    }),
  );
}

async function expectNoHorizontalOverflow(page: Page, pageName: string): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(
          () => document.documentElement.scrollWidth <= document.documentElement.clientWidth,
        ),
      { message: `${pageName} should have no horizontal overflow` },
    )
    .toBe(true);
}

async function openResponsivePage(
  page: Page,
  pageCase: (typeof PAGE_CASES)[number],
): Promise<void> {
  await page.goto(pageCase.path);
  await expect(page.getByRole('heading', { name: pageCase.heading, exact: true })).toBeVisible();
}

test.describe('Responsive page matrix', () => {
  test.beforeEach(async ({ page }) => {
    await mockResponsiveApis(page);
  });

  test('RESP-01: key pages do not overflow a 375px viewport', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });

    for (const pageCase of PAGE_CASES) {
      await openResponsivePage(page, pageCase);
      await expectNoHorizontalOverflow(page, `${pageCase.name} at 375px`);
    }
  });

  test('RESP-02: key pages do not overflow a 1280px viewport', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });

    for (const pageCase of PAGE_CASES) {
      await openResponsivePage(page, pageCase);
      await expectNoHorizontalOverflow(page, `${pageCase.name} at 1280px`);
    }
  });

  test('RESP-06: key pages reflow without overflow at a 200% equivalent viewport', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 800 });

    for (const pageCase of PAGE_CASES) {
      await openResponsivePage(page, pageCase);
      await expectNoHorizontalOverflow(page, `${pageCase.name} at the 200% equivalent viewport`);
    }
  });

  test('RESP-02: mobile bottom navigation is hidden at 1280px', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await openResponsivePage(page, PAGE_CASES[0]);
    await expect(page.getByRole('navigation', { name: 'Main navigation' })).toBeHidden();
  });

  test('RESP-05: offline status card stays readable at 375px', async ({ page, context }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await openResponsivePage(page, PAGE_CASES[1]);

    await context.setOffline(true);
    try {
      const offlineDetail = page.getByText(
        'You are offline. Keep this draft open; reconnect before submitting.',
        { exact: true },
      );
      await expect(offlineDetail).toBeVisible();

      const bounds = await offlineDetail.boundingBox();
      const headingBounds = await page
        .getByRole('heading', { name: 'Quick Capture', exact: true })
        .boundingBox();
      expect(bounds).not.toBeNull();
      expect(headingBounds).not.toBeNull();
      expect(bounds!.width).toBeGreaterThanOrEqual(280);
      expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(headingBounds!.y);
    } finally {
      await context.setOffline(false);
    }
  });
});

test.describe('Mobile bottom navigation', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await mockResponsiveApis(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Capture', exact: true })).toBeVisible();
  });

  test('RESP-03: all five named items are visible at 375px', async ({ page }) => {
    const navigation = page.getByRole('navigation', { name: 'Main navigation' });
    await expect(navigation).toBeVisible();

    for (const name of ['Home', 'Inspect', 'Building', 'Data', 'Admin']) {
      await expect(navigation.getByRole('button', { name, exact: true })).toBeVisible();
    }
  });

  test('RESP-03: each mobile item opens its canonical destination', async ({ page }) => {
    const navigation = page.getByRole('navigation', { name: 'Main navigation' });
    const cases = [
      { name: 'Inspect', path: '/custodial-inspection', heading: 'Submit Inspection' },
      { name: 'Building', path: '/whole-building-inspection', heading: 'Whole Building Inspection' },
      { name: 'Data', path: '/inspection-data', heading: 'Enhanced Data & Reports' },
      { name: 'Admin', path: '/admin-inspections', heading: 'Admin Access' },
    ] as const;

    for (const item of cases) {
      await page.goto('/');
      await navigation.getByRole('button', { name: item.name, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`${item.path}$`));
      await expect(page.getByRole('heading', { name: item.heading, exact: true })).toBeVisible();
    }

    await navigation.getByRole('button', { name: 'Home', exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole('heading', { name: 'Capture', exact: true })).toBeVisible();
  });

  test('RESP-04: the last dashboard action stays above the fixed navigation', async ({ page }) => {
    const navigation = page.getByRole('navigation', { name: 'Main navigation' });
    const finalAction = page.getByRole('button', { name: 'Rating Criteria', exact: true });

    await finalAction.scrollIntoViewIfNeeded();
    await expect(finalAction).toBeVisible();

    const actionBounds = await finalAction.boundingBox();
    const navigationBounds = await navigation.boundingBox();
    expect(actionBounds).not.toBeNull();
    expect(navigationBounds).not.toBeNull();
    expect(actionBounds!.y + actionBounds!.height).toBeLessThanOrEqual(navigationBounds!.y);

    await finalAction.click();
    await expect(page).toHaveURL(/\/rating-criteria$/);
  });
});