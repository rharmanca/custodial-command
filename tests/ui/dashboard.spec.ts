import { expect, test, type Page } from '@playwright/test';

test.use({ serviceWorkers: 'block' });

const pendingInspection = {
  id: 42,
  school: 'main-campus',
  locationDescription: 'Main Hall',
  photoCount: 2,
  images: [],
};

const scheduleItem = {
  id: 7,
  scheduleId: 12,
  scheduleName: 'Morning walkthrough',
  school: 'main-campus',
  locationDescription: 'Main Hall',
  scheduledDate: '2026-07-18',
  status: 'pending',
};

async function mockDashboardApis(page: Page): Promise<void> {
  await page.addInitScript(() => {
    localStorage.setItem('admin-session-token', 'dashboard-test-token');
    window.sessionStorage.setItem('adminToken', 'dashboard-test-token');
  });

  await page.route('**/api/inspections/pending**', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: [pendingInspection],
        pagination: {
          currentPage: 1,
          totalPages: 1,
          totalCount: 1,
          totalRecords: 1,
          limit: 3,
        },
      }),
    });
  });

  await page.route('**/api/schedules/today', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: [scheduleItem] }),
    });
  });
}

test.describe('Dashboard', () => {
  test.beforeEach(async ({ page }) => {
    await mockDashboardApis(page);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Capture', exact: true })).toBeVisible();
  });

  test('renders all dashboard sections from deterministic API fixtures', async ({ page }) => {
    await expect(page.getByRole('heading', { name: 'Capture', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Review Inspections' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Analyze', exact: true })).toBeVisible();
    await expect(page.getByRole('heading', { name: "Today's Schedule" })).toBeVisible();
    await expect(page.getByText('Morning walkthrough')).toBeVisible();
    await expect(page.getByRole('status', { name: '1 inspection pending review' })).toBeVisible();
  });

  test('uses named icon actions with semantic buttons and field-sized targets', async ({ page }) => {
    const labels = [
      'Quick Capture',
      'Report Concern',
      'Single Area',
      'Building Inspection',
      'Building Scores',
      'Analytics',
      'Data & Reports',
      'Monthly Feedback',
      'Schedule Reports',
      'Manage Schedules',
      'Rating Criteria',
    ];

    for (const label of labels) {
      const action = page.getByRole('button', { name: label, exact: true });
      await expect(action, `${label} should be a visible named action`).toBeVisible();
      await expect(action).toHaveAttribute('type', 'button');
      await expect(action.locator('svg[aria-hidden="true"]')).toHaveCount(1);
      expect(await action.textContent()).not.toMatch(/[📝🔍🏢📈📊📋📄📅🗓️ℹ️]/u);

      const box = await action.boundingBox();
      expect(box?.width, `${label} should be at least 48px wide`).toBeGreaterThanOrEqual(48);
      expect(box?.height, `${label} should be at least 48px high`).toBeGreaterThanOrEqual(48);
    }
  });

  test('opens each dashboard action at its canonical URL', async ({ page }) => {
    const routes = [
      ['Quick Capture', '/quick-capture'],
      ['Report Concern', '/custodial-notes'],
      ['Single Area', '/custodial-inspection'],
      ['Building Inspection', '/whole-building-inspection'],
      ['Building Scores', '/scores-dashboard'],
      ['Analytics', '/analytics-dashboard'],
      ['Data & Reports', '/inspection-data'],
      ['Monthly Feedback', '/monthly-feedback'],
      ['Schedule Reports', '/schedule-reports'],
      ['Manage Schedules', '/schedule-management'],
      ['Rating Criteria', '/rating-criteria'],
    ] as const;

    for (const [label, path] of routes) {
      await page.goto('/');
      await expect(page.getByRole('button', { name: label, exact: true })).toBeVisible();
      await page.getByRole('button', { name: label, exact: true }).click();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
    }
  });

  test('preserves the pending inspection id when opening an individual review', async ({ page }) => {
    await page.getByRole('button', { name: /Main Hall.*Main Campus/ }).click();
    await expect(page).toHaveURL(/\/photo-review\?id=42$/);
  });
});

test('shows an honest retry state when the pending list API fails', async ({ page }) => {
  let shouldFailListRequest = true;

  await page.addInitScript(() => {
    localStorage.setItem('admin-session-token', 'dashboard-test-token');
    window.sessionStorage.setItem('adminToken', 'dashboard-test-token');
  });
  await page.route('**/api/inspections/pending**', async (route) => {
    const requestUrl = new URL(route.request().url());
    if (requestUrl.searchParams.get('limit') === '3' && shouldFailListRequest) {
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Pending review service unavailable' }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: [pendingInspection],
        pagination: { currentPage: 1, totalPages: 1, totalCount: 1, totalRecords: 1, limit: 3 },
      }),
    });
  });
  await page.route('**/api/schedules/today', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, data: [] }),
    });
  });

  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Capture', exact: true })).toBeVisible();
  await expect(page.getByText('Pending inspections are temporarily unavailable.')).toBeVisible();
  await expect(page.getByRole('status', { name: 'Pending count unavailable' })).toBeVisible();
  await expect(page.getByText(/No inspections pending review/i)).not.toBeVisible();

  shouldFailListRequest = false;
  await page.getByRole('button', { name: 'Retry loading pending inspections' }).click();
  await expect(page.getByRole('button', { name: 'Review All Pending' })).toBeVisible();
});
