import { test, expect, adminLogin, adminLogout } from './fixtures/auth';

test.describe.configure({ mode: 'serial' });
test.describe('Authentication', () => {
  test('should log in with valid admin credentials', async ({ page }) => {
    // Log in using the shared helper (handles navigation)
    await adminLogin(page);

    // Verify admin-only UI is visible
    await expect(page.getByRole('heading', { name: 'Admin Panel' })).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole('button', { name: /Logout/i })).toBeVisible();
    await expect(page.getByRole('tab', { name: /Manage Inspections/i })).toBeVisible({ timeout: 15000 });
  });

  test('should log out and lose admin access', async ({ page }) => {
    // Log in first (handles navigation)
    await adminLogin(page);

    // Verify we are logged in
    await expect(page.getByRole('heading', { name: 'Admin Panel' })).toBeVisible({ timeout: 15000 });

    // Log out
    await adminLogout(page);

    // Verify login form reappears
    await expect(page.getByRole('heading', { name: 'Admin Access' })).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole('heading', { name: 'Admin Panel' })).not.toBeVisible();
    await expect(page.locator('#username')).toBeVisible();
  });

  test('should show error for invalid credentials', async ({ page }) => {
    // Navigate to the app
    await page.goto('/');
    await page.waitForLoadState('domcontentloaded');

    // Navigate to admin page
    await page.getByRole('menuitem', { name: 'Admin inspections panel' }).click();

    // Wait for login form
    await expect(page.getByRole('heading', { name: 'Admin Access' })).toBeVisible({ timeout: 15000 });

    // Enter invalid credentials
    await page.fill('#username', 'wronguser');
    await page.fill('#password', 'wrongpassword');
    await page.getByRole('button', { name: 'Login' }).click();

    // Verify error message appears
    const errorElement = page.getByRole('alert').first();
    await expect(errorElement).toBeVisible({ timeout: 5000 });
    const errorText = await errorElement.textContent();
    expect(errorText).toBeTruthy();
    expect(errorText!.length).toBeGreaterThan(0);

    // Verify still on login form, not admin panel
    await expect(page.getByRole('heading', { name: 'Admin Panel' })).not.toBeVisible();
  });
});
