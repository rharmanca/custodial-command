import { adminLogin, expect, loginAsAdmin, test } from './fixtures/auth';

test.describe.configure({ mode: 'serial' });

test.describe('Admin Inspections', () => {
  test('should login via page form and load Admin Panel (ADMIN-01)', async ({ page }) => {
    test.setTimeout(90000);
    await adminLogin(page);

    // Verify tabs are visible
    const manageTab = page.getByRole('tab', { name: /Manage Inspections/i });
    const criteriaTab = page.getByRole('tab', { name: /Edit Criteria/i });
    await expect(manageTab).toBeVisible({ timeout: 10000 });
    await expect(criteriaTab).toBeVisible({ timeout: 10000 });

    // Wait for inspection data to load
    await page.waitForTimeout(2000);

    // Soft-assert: either inspection cards or empty state
    const hasInspections = page.getByText('single_room').or(page.getByText('whole_building')).or(page.getByText('Ratings:')).first();
    const emptyState = page.getByText('No inspections found');

    const inspectionsVisible = await hasInspections.isVisible().catch(() => false);
    const emptyVisible = await emptyState.isVisible().catch(() => false);

    expect.soft(
      inspectionsVisible || emptyVisible,
      'Should show inspection cards or empty state'
    ).toBeTruthy();
  });

  test('should navigate between Admin Panel tabs', async ({ page }) => {
    await page.goto('/', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('h2#capture-heading')).toBeVisible({ timeout: 15000 });
    await loginAsAdmin(page);
    await page.goto('/admin-inspections');

    const adminPanel = page.getByRole('heading', { name: 'Admin Panel' });
    await expect(adminPanel).toBeVisible({ timeout: 15000 });

    // Click Edit Criteria tab
    const criteriaTab = page.getByRole('tab', { name: /Edit Criteria/i });
    await criteriaTab.click();
    await expect(criteriaTab).toHaveAttribute('data-state', 'active', { timeout: 5000 });

    // Verify criteria content is visible in active panel
    const activePanel = page.locator('[role="tabpanel"][data-state="active"]');
    const criteriaContent = activePanel.getByText(/Inspection Criteria Management/i)
      .or(activePanel.locator('[class*="Card"]').first());

    expect.soft(
      await criteriaContent.isVisible().catch(() => false),
      'Edit Criteria tab should show criteria management content'
    ).toBeTruthy();

    // Click back to Manage Inspections tab
    const manageTab = page.getByRole('tab', { name: /Manage Inspections/i });
    await manageTab.click();
    await expect(manageTab).toHaveAttribute('data-state', 'active', { timeout: 5000 });

    // Verify Logout button is visible
    await expect(page.getByRole('button', { name: /Logout/i })).toBeVisible({ timeout: 5000 });
  });
});
