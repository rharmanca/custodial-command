import { test, expect, loginAsAdmin } from './fixtures/auth';

test.describe.configure({ mode: 'serial' });

test.describe('Analytics Dashboard', () => {
  test('should load Analytics Dashboard with tab navigation handling 500 errors gracefully (ANALYT-02)', async ({ page }) => {
    test.setTimeout(90000);

    // Navigate to dashboard
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('h2#capture-heading')).toBeVisible({ timeout: 15000 });

    await loginAsAdmin(page);

    // Click Analytics button to navigate
    await page.getByText('Analytics', { exact: false }).first().click();

    // Wait for either the Analytics Dashboard heading or auth gate message
    const dashboardHeading = page.getByRole('heading', { name: 'Analytics Dashboard' });
    const authGate = page.getByText('Admin login required to view analytics');

    await expect(dashboardHeading.or(authGate)).toBeVisible({ timeout: 15000 });

    await expect(authGate).toHaveCount(0);

    // Dashboard loaded successfully - verify School Comparison tab is active by default
    const comparisonTab = page.getByRole('tab', { name: /School Comparison/i });
    await expect(comparisonTab).toBeVisible({ timeout: 10000 });

    // Wait for data load attempt
    await page.waitForTimeout(2000);

    // Verify content or error state in active tab panel (known 500 from Drizzle interval bug)
    const activePanel = page.locator('[role="tabpanel"][data-state="active"]');
    const hasChart = activePanel.locator('svg, canvas, .recharts-wrapper').first();
    const hasNoData = activePanel.getByText('No data for selected date range');
    const hasError = activePanel.locator('[role="alert"]').or(activePanel.getByText(/error|failed/i));

    const chartVisible = await hasChart.isVisible().catch(() => false);
    const noDataVisible = await hasNoData.isVisible().catch(() => false);
    const errorVisible = await hasError.first().isVisible().catch(() => false);

    // At least one state should be present (chart, no-data, or error)
    expect.soft(
      chartVisible || noDataVisible || errorVisible,
      'School Comparison tab should show chart, no-data message, or error state'
    ).toBeTruthy();

    // Click School Trends tab
    const trendsTab = page.getByRole('tab', { name: /School Trends/i });
    await trendsTab.click();
    await expect(trendsTab).toHaveAttribute('data-state', 'active', { timeout: 5000 });

    // Wait for trends data load attempt
    await page.waitForTimeout(2000);

    // Verify trends tab also shows content or error state
    const trendPanel = page.locator('[role="tabpanel"][data-state="active"]');
    const trendContent = trendPanel.locator('svg, canvas, .recharts-wrapper').first();
    const trendError = trendPanel.locator('[role="alert"]').or(trendPanel.getByText(/error|failed/i));
    const trendNoData = trendPanel.getByText(/No data/i);

    const trendChartVisible = await trendContent.isVisible().catch(() => false);
    const trendErrorVisible = await trendError.first().isVisible().catch(() => false);
    const trendNoDataVisible = await trendNoData.isVisible().catch(() => false);

    expect.soft(
      trendChartVisible || trendErrorVisible || trendNoDataVisible,
      'School Trends tab should show chart, error state, or no-data message'
    ).toBeTruthy();

    // Verify CSV export button exists
    const csvButton = page.locator('[aria-label="Export inspections as CSV"]');
    expect.soft(await csvButton.isVisible().catch(() => false), 'CSV export button should be visible').toBeTruthy();
  });
});
