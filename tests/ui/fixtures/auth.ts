import { test as base, expect } from '@playwright/test';
import type { Page } from '@playwright/test';

import {
  createQuickCapture,
  deleteInspection,
  loginAsAdmin,
  requireE2EAdminCredentials,
  type CreatedQuickCapture,
} from './api';

/**
 * Logs in as admin by navigating to the admin page and submitting credentials.
 * Returns the page after successful login (Admin Panel heading visible).
 */
async function adminLogin(page: Page): Promise<Page> {
  const credentials = requireE2EAdminCredentials();
  await page.goto('/');
  await page.waitForLoadState('domcontentloaded');

  // Click the Admin button in top nav.
  // Desktop nav (App.tsx): role="menuitem" aria-label="Admin inspections panel" — shown at all breakpoints above mobile.
  // Mobile bottom nav (MobileBottomNav.tsx): plain button aria-label="Admin" — shown only at mobile (md:hidden inverse).
  // aria-label must match exactly — update if nav item label changes.
  const adminDesktop = page.getByRole('menuitem', { name: 'Admin inspections panel' });
  const adminMobile = page.getByRole('button', { name: 'Admin', exact: true });
  const adminButton = adminDesktop.or(adminMobile);
  await adminButton.first().click();

  // Wait for login form
  await expect(page.getByRole('heading', { name: 'Admin Access' })).toBeVisible({ timeout: 15000 });

  // Fill credentials and submit
  await page.fill('#username', credentials.username);
  await page.fill('#password', credentials.password);
  await page.getByRole('button', { name: 'Login' }).click();

  // Wait for successful login
  await expect(page.getByRole('heading', { name: 'Admin Panel' })).toBeVisible({ timeout: 15000 });

  return page;
}

/**
 * Logs out from the admin panel.
 * Waits for the login form to reappear.
 */
async function adminLogout(page: Page): Promise<void> {
  await page.getByRole('button', { name: /Logout/i }).click();

  // Wait for login form to reappear
  await expect(page.getByRole('heading', { name: 'Admin Access' })).toBeVisible({ timeout: 15000 });
}

/**
 * Navigates back to the home/dashboard page.
 */
async function navigateHome(page: Page): Promise<void> {
  await page.getByRole('menuitem', { name: /Home page/i }).click();

  // Wait for dashboard content
  await expect(page.getByRole('heading', { name: 'Capture', exact: true })).toBeVisible({
    timeout: 15_000,
  });
}

// Extend the base test with auth fixtures
type AuthFixtures = {
  adminLogin: (page: Page) => Promise<Page>;
  adminLogout: (page: Page) => Promise<void>;
  navigateHome: (page: Page) => Promise<void>;
  pendingInspection: CreatedQuickCapture & { cleanup: () => Promise<void> };
};

const test = base.extend<AuthFixtures>({
  adminLogin: async ({}, use) => {
    await use(adminLogin);
  },
  adminLogout: async ({}, use) => {
    await use(adminLogout);
  },
  navigateHome: async ({}, use) => {
    await use(navigateHome);
  },
  pendingInspection: async ({ request }, use, testInfo) => {
    const sessionToken = await loginAsAdmin(request);
    const created = await createQuickCapture(request, {
      workerIndex: testInfo.workerIndex,
    });
    let cleanedUp = false;
    const cleanup = async () => {
      if (cleanedUp) {
        return;
      }
      await deleteInspection(request, created.id, sessionToken);
      cleanedUp = true;
    };

    try {
      await use({ ...created, cleanup });
    } finally {
      await cleanup();
    }
  },
});

export { test, expect, adminLogin, adminLogout, navigateHome, loginAsAdmin };
