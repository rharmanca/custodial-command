import { test, expect } from './fixtures/auth';

test.describe.configure({ mode: 'serial' });

test.describe('Whole Building Inspection', () => {
  test('should load whole building inspection page', async ({ page }) => {
    // Navigate to dashboard
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('h2#capture-heading')).toBeVisible({ timeout: 15000 });

    // Click the dashboard's named building-inspection action.
    const buildingBtn = page.getByRole('button', {
      name: 'Building Inspection',
      exact: true,
    });
    await expect(buildingBtn).toBeVisible({ timeout: 15000 });
    await buildingBtn.click();

    // Wait for dashboard to disappear (page transition)
    await expect(page.locator('h2#capture-heading')).not.toBeVisible({ timeout: 15000 });

    // Wait for page content to render
    await page.waitForTimeout(2000);

    // The page may show different states depending on draft state:
    // a) "Building Inspection Options" heading (inspection selector)
    // b) "Start New Building Inspection" button
    // c) "Building Information" form card (no draft, showing form directly)
    // d) "Current Inspection" card (resuming a draft)
    const hasOptions = await page.getByText('Building Inspection Options').isVisible().catch(() => false);
    const hasStartNew = await page.getByText('Start New Building Inspection').first().isVisible().catch(() => false);
    const hasBuildingInfo = await page.getByText('Building Information').isVisible().catch(() => false);
    const hasCurrentInspection = await page.getByText('Current Inspection').isVisible().catch(() => false);
    const hasInspectorLabel = await page.getByText('Inspector Name').first().isVisible().catch(() => false);

    expect(
      hasOptions || hasStartNew || hasBuildingInfo || hasCurrentInspection || hasInspectorLabel,
      'Building inspection page should show options, start new button, or form fields'
    ).toBeTruthy();

    // Verify Back button is present for navigation
    const backButton = page.getByRole('button', { name: /Back/i });
    await expect(backButton).toBeVisible({ timeout: 15000 });
  });

  test('should start new building inspection and show room categories', async ({ page }) => {
    test.slow(); // This test fills out a form and interacts with selects

    // Navigate to dashboard
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('h2#capture-heading')).toBeVisible({ timeout: 15000 });

    // Click the dashboard's named building-inspection action.
    const buildingBtn = page.getByRole('button', {
      name: 'Building Inspection',
      exact: true,
    });
    await expect(buildingBtn).toBeVisible({ timeout: 15000 });
    await buildingBtn.click();

    // Wait for page transition
    await expect(page.locator('h2#capture-heading')).not.toBeVisible({ timeout: 15000 });

    // Wait for content to fully render
    await page.waitForTimeout(3000);

    // Handle various page states:
    // 1. If "Start New Building Inspection" button is visible, click it
    const startNewBtn = page.getByText('Start New Building Inspection').first();
    if (await startNewBtn.isVisible().catch(() => false)) {
      await startNewBtn.click();
      await page.waitForTimeout(1500);
    }

    // 2. If "Switch to Different Inspection" is visible (resumed draft), click it then start new
    const switchBtn = page.getByText('Switch to Different Inspection');
    if (await switchBtn.isVisible().catch(() => false)) {
      await switchBtn.click();
      await page.waitForTimeout(1000);
      if (await startNewBtn.isVisible().catch(() => false)) {
        await startNewBtn.click();
        await page.waitForTimeout(1500);
      }
    }

    // Now the form should be visible. Wait for the inspector name input to appear
    const inspectorInput = page.locator('#inspectorName');
    await expect(inspectorInput).toBeVisible({ timeout: 15000 });

    // Check if inspector name input needs filling (might be pre-filled from draft)
    const inspectorValue = await inspectorInput.inputValue().catch(() => '');
    if (!inspectorValue) {
      await inspectorInput.fill('Test Inspector');
    }

    // Check if school needs selecting
    const schoolTrigger = page.getByText('Select school');
    if (await schoolTrigger.isVisible().catch(() => false)) {
      await schoolTrigger.click();
      await page.waitForTimeout(500);
      const mainCampusOption = page.getByRole('option', { name: 'Main Campus' });
      await expect(mainCampusOption).toBeVisible({ timeout: 5000 });
      await mainCampusOption.click();
      await page.waitForTimeout(500);
    }

    // Check if date needs filling
    const dateInput = page.locator('input[type="date"]');
    const dateValue = await dateInput.inputValue().catch(() => '');
    if (!dateValue) {
      await dateInput.fill('2026-03-08');
    }

    // Wait for category cards to render after form is filled
    await page.waitForTimeout(1500);

    // Verify room category cards appear in the Quick Jump section or Inspection Progress
    // The Quick Jump shows: Exterior, Gym, Classroom, Cafeteria, Utility, Admin, Hallway, Stairwell, Restroom, Staff
    const hasClassroom = await page.getByText('Classroom').first().isVisible().catch(() => false);
    const hasRestroom = await page.getByText('Restroom').first().isVisible().catch(() => false);
    const hasExterior = await page.getByText('Exterior').first().isVisible().catch(() => false);
    const hasHallway = await page.getByText('Hallway').first().isVisible().catch(() => false);
    const hasGym = await page.getByText('Gym').first().isVisible().catch(() => false);

    expect(
      hasClassroom || hasRestroom || hasExterior || hasHallway || hasGym,
      'Room category cards should be visible (Quick Jump or Inspection Progress)'
    ).toBeTruthy();

    // Verify overall progress or category count text is present
    const hasOverallProgress = await page.getByText('Overall Progress').isVisible().catch(() => false);
    const hasRoomCount = await page.getByText(/\d+ of \d+/).first().isVisible().catch(() => false);
    const hasQuickJump = await page.getByText('Quick Jump').isVisible().catch(() => false);

    expect(
      hasOverallProgress || hasRoomCount || hasQuickJump,
      'Overall progress, room counts, or quick jump navigation should be visible'
    ).toBeTruthy();

    // Navigate back to dashboard via Back button
    const backButton = page.getByRole('button', { name: /Back/i });
    await backButton.click();
    await expect(page.locator('h2#capture-heading')).toBeVisible({ timeout: 15000 });
  });
});
