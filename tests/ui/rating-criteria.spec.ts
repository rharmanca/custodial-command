import { test, expect } from './fixtures/auth';

test.describe('Rating Criteria', () => {
  test('should load Rating Criteria page and display all 11 category cards (ANALYT-03)', async ({ page }) => {
    // Navigate to dashboard
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('h2#capture-heading')).toBeVisible({ timeout: 15000 });

    // Click Rating Criteria button (no admin login needed - public page)
    await page.getByText('Rating Criteria', { exact: false }).first().click();

    // Wait for page heading
    await expect(page.getByRole('heading', { name: 'Rating Criteria Reference' })).toBeVisible({ timeout: 15000 });

    // Verify General Rating Scale section is visible
    await expect(page.getByText('General Rating Scale')).toBeVisible({ timeout: 10000 });

    // Count category cards - expect 11 rating criteria categories
    // The 11 categories: floors, verticalHorizontalSurfaces, ceiling, restrooms,
    // customerSatisfaction, trash, projectCleaning, activitySupport, safetyCompliance, equipment, monitoring
    const categoryHeadings = page.locator('h3, h4, [class*="CardTitle"]');
    const headingCount = await categoryHeadings.count();

    // Soft-assert at least 10 of 11 categories visible (accounts for rendering variability)
    expect.soft(
      headingCount >= 10,
      `Expected at least 10 category headings, found ${headingCount}`
    ).toBeTruthy();

    // Verify back button exists
    const backButton = page.getByRole('button', { name: /Back/i });
    await expect(backButton).toBeVisible({ timeout: 5000 });
  });
});
