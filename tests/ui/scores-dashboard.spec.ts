import { test, expect } from './fixtures/auth';

test.describe.configure({ mode: 'serial' });

test.describe('Scores Dashboard', () => {
  test('should load Scores Dashboard with summary cards and date filters (ANALYT-01)', async ({ page }) => {
    // Navigate to dashboard
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('h2#capture-heading')).toBeVisible({ timeout: 15000 });

    // No admin login needed (Scores Dashboard is public)
    // Click "Building Scores" button on the dashboard
    await page.getByText('Building Scores', { exact: false }).first().click();

    // Wait for Building Scores Dashboard heading
    await expect(page.getByRole('heading', { name: 'Building Scores Dashboard' })).toBeVisible({ timeout: 15000 });

    // Wait for data to load (LoadingOverlay pattern)
    await page.waitForTimeout(2000);

    // Verify summary cards: soft-check at least 2 of 4 cards visible
    const cardTexts = ['Total Schools', 'Level 2 Compliance', 'Network Average', 'Needs Attention'];
    let visibleCards = 0;
    for (const cardText of cardTexts) {
      const isVisible = await page.getByText(cardText).isVisible().catch(() => false);
      if (isVisible) visibleCards++;
    }
    expect.soft(visibleCards >= 2, `Should show at least 2 of 4 summary cards (found ${visibleCards})`).toBeTruthy();

    // Verify date filter controls exist
    const hasStartDate = await page.locator('#startDate').isVisible().catch(() => false);
    const hasEndDate = await page.locator('#endDate').isVisible().catch(() => false);
    expect.soft(hasStartDate, 'Start date filter should be visible').toBeTruthy();
    expect.soft(hasEndDate, 'End date filter should be visible').toBeTruthy();

    // Soft-check for either "All School Scores" card OR empty state
    const hasScores = await page.getByText('All School Scores').isVisible().catch(() => false);
    const hasEmpty = await page.getByText('No scores available for the selected date range').isVisible().catch(() => false);
    expect.soft(hasScores || hasEmpty, 'Should show either school scores or empty state').toBeTruthy();

    // Verify back button exists
    const backButton = await page.getByRole('button', { name: /Back/i }).isVisible().catch(() => false);
    expect.soft(backButton, 'Back button should be visible').toBeTruthy();
  });
});
