import { test, expect } from './fixtures/auth';

test.describe.configure({ mode: 'serial' });

test.describe('Inspection Data Page', () => {
  test('should load inspection data page with Overview tab and KPI cards', async ({ page }) => {
    // Navigate to dashboard
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('h2#capture-heading')).toBeVisible({ timeout: 15000 });

    // Click "Inspection Data" or "Data & Reports" on the dashboard (in Analyze section)
    await page.getByText('Data & Reports', { exact: false }).first().click();

    // Verify page heading
    await expect(
      page.getByRole('heading', { name: 'Enhanced Data & Reports' })
    ).toBeVisible({ timeout: 15000 });

    // Wait for skeleton loaders to resolve -- wait for actual content
    // The loading state shows Skeleton components; when loaded, the KPI cards appear
    await page.waitForTimeout(2000);

    // Verify Overview tab is active by default
    const overviewTab = page.getByRole('tab', { name: 'Overview' });
    await expect(overviewTab).toBeVisible({ timeout: 15000 });
    await expect(overviewTab).toHaveAttribute('data-state', 'active');

    // Soft-assert KPI cards are present
    const kpiLabels = ['Total Inspections', 'Average Rating', 'Schools', 'Custodial Notes'];
    let visibleKpiCount = 0;

    for (const label of kpiLabels) {
      const isVisible = await page.getByText(label, { exact: false }).first().isVisible().catch(() => false);
      if (isVisible) visibleKpiCount++;
    }

    expect(
      visibleKpiCount >= 2,
      `At least 2 of 4 KPI cards should be visible, found ${visibleKpiCount}`
    ).toBeTruthy();
  });

  test('should navigate all 7 tabs with content rendering', async ({ page }) => {
    test.slow(); // Tab navigation iterates through many tabs

    // Navigate to inspection data page
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('h2#capture-heading')).toBeVisible({ timeout: 15000 });

    await page.getByText('Data & Reports', { exact: false }).first().click();
    await expect(
      page.getByRole('heading', { name: 'Enhanced Data & Reports' })
    ).toBeVisible({ timeout: 15000 });

    // Wait for initial load
    await page.waitForTimeout(2000);

    // Define all 7 tabs
    const tabNames = ['Overview', 'Problem Areas', 'Charts', 'By School', 'By Date', 'By Inspector', 'Custodial Notes'];

    // Overview is already active, verify its active tab panel is visible
    const initialPanel = page.locator('[role="tabpanel"][data-state="active"]');
    await expect(initialPanel).toBeVisible({ timeout: 10000 });

    // Navigate through remaining tabs
    for (const tabName of tabNames.slice(1)) {
      const tab = page.getByRole('tab', { name: tabName });
      await expect(tab).toBeVisible({ timeout: 10000 });
      await tab.click();

      // Wait for content to load
      await page.waitForTimeout(1000);

      // Verify the clicked tab is now active
      await expect(tab).toHaveAttribute('data-state', 'active', { timeout: 10000 });

      // Verify the active tab panel is visible
      const activePanel = page.locator('[role="tabpanel"][data-state="active"]');
      await expect(activePanel).toBeVisible({ timeout: 10000 });
    }

    // Verify the sticky TabsList is still visible after clicking last tab
    const tabsList = page.locator('[role="tablist"]');
    await expect(tabsList).toBeVisible({ timeout: 10000 });
  });

  test('should display filter controls that are interactive', async ({ page }) => {
    // Navigate to inspection data page
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('h2#capture-heading')).toBeVisible({ timeout: 15000 });

    await page.getByText('Data & Reports', { exact: false }).first().click();
    await expect(
      page.getByRole('heading', { name: 'Enhanced Data & Reports' })
    ).toBeVisible({ timeout: 15000 });

    // Wait for load
    await page.waitForTimeout(2000);

    // Look for AdvancedFilters toggle -- may be a button with "Filters" or "Advanced Filters" text
    const filtersToggle = page.getByRole('button', { name: /filter/i }).first();
    const hasFiltersToggle = await filtersToggle.isVisible().catch(() => false);

    if (hasFiltersToggle) {
      await filtersToggle.click();
      // Wait for filter panel to expand
      await page.waitForTimeout(500);
    }

    // Look for FilterPresets -- buttons like "Last 7 Days", "Last 30 Days", etc.
    const presetButtons = page.getByRole('button', { name: /last \d+ days|this month|this week|all time|clear/i });
    const hasPresets = await presetButtons.first().isVisible().catch(() => false);

    expect.soft(
      hasPresets || hasFiltersToggle,
      'Filter controls or presets should be visible on the page'
    ).toBeTruthy();

    // Look for tag filter section -- "Filter by Tags" heading
    const tagFilterHeading = page.getByText('Filter by Tags');
    const hasTagFilter = await tagFilterHeading.isVisible().catch(() => false);

    expect.soft(
      hasTagFilter,
      'Tag filter section should be present'
    ).toBeTruthy();

    // Navigate back to dashboard
    const backButton = page.getByLabel('Go back');
    await backButton.click();
    await expect(page.locator('h2#capture-heading')).toBeVisible({ timeout: 15000 });
  });
});
