import { test, expect } from './fixtures/auth';

test.describe.configure({ mode: 'serial' });

test.describe('Monthly Feedback Page', () => {
  test('should load monthly feedback page with content or empty state', async ({ page }) => {
    // Navigate to dashboard
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('h2#capture-heading')).toBeVisible({ timeout: 15000 });

    // Click Monthly Feedback on the dashboard
    await page.getByText('Monthly Feedback', { exact: false }).first().click();

    // Verify page heading
    await expect(
      page.getByRole('heading', { name: 'Monthly Feedback Reports' })
    ).toBeVisible({ timeout: 15000 });

    // Wait for loading to complete -- "Loading feedback..." should disappear
    await page.getByText('Loading feedback...').waitFor({ state: 'hidden', timeout: 15000 }).catch(() => {
      // May have already resolved before we checked
    });

    // Soft-assert content state: either records or empty state
    const hasRecords = await page.getByText(/Showing \d+ of \d+/).isVisible().catch(() => false);
    const hasEmptyState = await page.getByRole('heading', { name: 'No Feedback Found' }).isVisible().catch(() => false);

    expect(
      hasRecords || hasEmptyState,
      'Page should show either feedback records or empty state'
    ).toBeTruthy();

    // Verify "Browse Feedback" tab is the active/default tab
    const browseTab = page.getByRole('tab', { name: /Browse Feedback/i });
    await expect(browseTab).toBeVisible({ timeout: 15000 });
    await expect(browseTab).toHaveAttribute('data-state', 'active');
  });

  test('should display filter controls that are interactive', async ({ page }) => {
    // Navigate to dashboard then to monthly feedback
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('h2#capture-heading')).toBeVisible({ timeout: 15000 });

    await page.getByText('Monthly Feedback', { exact: false }).first().click();
    await expect(
      page.getByRole('heading', { name: 'Monthly Feedback Reports' })
    ).toBeVisible({ timeout: 15000 });

    // Verify search input exists
    const searchInput = page.getByLabel('Search feedback by title, uploader, notes or month');
    await expect(searchInput).toBeVisible({ timeout: 15000 });

    // Verify school filter exists
    const schoolFilter = page.getByLabel('Filter by school');
    await expect(schoolFilter).toBeVisible({ timeout: 15000 });

    // Verify year filter exists
    const yearFilter = page.getByLabel('Filter by year');
    await expect(yearFilter).toBeVisible({ timeout: 15000 });

    // Verify month filter exists
    const monthFilter = page.getByLabel('Filter by month');
    await expect(monthFilter).toBeVisible({ timeout: 15000 });

    // Click school filter to verify it opens (interactive)
    await schoolFilter.click();
    // Wait for dropdown options to appear -- look for a school option in the dropdown content
    const dropdownContent = page.locator('[role="listbox"], [data-radix-select-content]');
    await expect(dropdownContent).toBeVisible({ timeout: 10000 });
    // Close by pressing Escape
    await page.keyboard.press('Escape');

    // Verify Clear Filters button is present
    await expect(page.getByText('Clear Filters')).toBeVisible({ timeout: 15000 });

    // Navigate back to dashboard
    const backButton = page.getByLabel('Go back');
    await backButton.click();
    await expect(page.locator('h2#capture-heading')).toBeVisible({ timeout: 15000 });
  });
});
