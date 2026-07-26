import { expect, test } from '@playwright/test';
import { injectAxe } from 'axe-playwright';
import type { Page } from '@playwright/test';

import {
  loginAsAdmin,
  requireE2EAdminCredentials,
} from './fixtures/api';

// Phase 40-02: All pre-existing color-contrast violations resolved via token palette update.
// Empty array retained for future use if new pre-existing violations are identified.
const KNOWN_SERIOUS_VIOLATIONS: string[] = [];

/**
 * Runs an axe accessibility scan on the current page.
 * Hard-fails on serious AND critical violations.
 * Known pre-existing violations listed in KNOWN_SERIOUS_VIOLATIONS are excluded from hard-fail.
 * All violations are logged with rule ID, impact level, description, and node count.
 */
async function runA11yScan(page: Page, pageName: string): Promise<void> {
  await injectAxe(page);

  // Run axe via page.evaluate for full control over violation handling
  const violations = await page.evaluate(() => {
    return new Promise<Array<{ id: string; impact: string | null; description: string; nodeCount: number; nodeSelectors: string[]; nodeHtml: string[] }>>((resolve, reject) => {
      (window as any).axe.run(
        document,
        { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa'] } },
        (_err: Error | null, results: any) => {
          if (_err || !results) {
            reject(_err ?? new Error('axe returned no results'));
            return;
          }
          resolve(
            (results.violations || []).map((v: any) => ({
              id: v.id,
              impact: v.impact,
              description: v.description,
              nodeCount: (v.nodes || []).length,
              nodeSelectors: (v.nodes || []).map((n: any) => (n.target || []).join(' > ')).slice(0, 5),
              nodeHtml: (v.nodes || []).map((n: any) => n.html || '').slice(0, 5),
            }))
          );
        }
      );
    });
  });

  // Log all violations for review (even non-critical)
  if (violations.length > 0) {
    console.log(`\n  Accessibility violations on "${pageName}" (${violations.length} total):`);
    for (const v of violations) {
      console.log(`    [${v.impact}] ${v.id}: ${v.description} (${v.nodeCount} node(s))`);
      if (v.nodeSelectors && v.nodeSelectors.length > 0) {
        console.log(`      Selectors: ${v.nodeSelectors.join(' | ')}`);
      }
      if (v.nodeHtml && v.nodeHtml.length > 0) {
        console.log(`      Elements: ${v.nodeHtml.join(' | ')}`);
      }
    }
  } else {
    console.log(`  No accessibility violations on "${pageName}"`);
  }

  const critical = violations.filter((v) => v.impact === 'critical');
  const serious = violations.filter((v) => v.impact === 'serious');

  // Hard-fail on actionable serious violations (known pre-existing violations are excluded)
  if (serious.length > 0) {
    const seriousIds = serious.map((v) => v.id).join(', ');
    console.log(`  NOTE: ${serious.length} serious violation(s) on "${pageName}": ${seriousIds}`);
    const actionableSerious = serious.filter((v) => !KNOWN_SERIOUS_VIOLATIONS.includes(v.id));
    if (actionableSerious.length > 0) {
      const actionableIds = actionableSerious.map((v) => v.id).join(', ');
      expect(
        actionableSerious,
        `Serious a11y violations on "${pageName}": ${actionableIds}`
      ).toHaveLength(0);
    }
  }

  // Hard-fail on critical violations
  if (critical.length > 0) {
    const criticalIds = critical.map((v) => v.id).join(', ');
    expect(
      critical,
      `Critical a11y violations on "${pageName}": ${criticalIds}`
    ).toHaveLength(0);
  }
}

test.describe.configure({ mode: 'serial' });
test.use({ serviceWorkers: 'block' });

// ---------------------------------------------------------------------------
// PUBLIC PAGES
// ---------------------------------------------------------------------------
const PUBLIC_PAGE_CASES = [
  { name: 'Dashboard', path: '/', heading: /Capture/i },
  { name: 'Quick Capture', path: '/quick-capture', heading: /^Quick Capture$/i },
  { name: 'Custodial Notes', path: '/custodial-notes', heading: /Submit Custodial Note/i },
  { name: 'Inspection Data', path: '/inspection-data', heading: /Enhanced Data & Reports/i },
  { name: 'Monthly Feedback', path: '/monthly-feedback', heading: /Monthly Feedback Reports/i },
  { name: 'Scores Dashboard', path: '/scores-dashboard', heading: /Building Scores Dashboard/i },
  { name: 'Rating Criteria', path: '/rating-criteria', heading: /Rating Criteria Reference/i },
] as const;

async function mockPublicApis(page: Page): Promise<void> {
  await page.route('**/health', route => route.fulfill({ status: 200, body: '' }));
  await page.route('**/api/**', route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/api/csrf-token') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ csrfToken: 'accessibility-test-token', expiresIn: 300_000 }),
      });
    }
    if (url.pathname === '/api/inspections/pending') {
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          data: [],
          pagination: {
            page: 1,
            limit: 100,
            totalCount: 0,
            totalRecords: 0,
            totalPages: 0,
            hasNextPage: false,
            hasPreviousPage: false,
          },
        }),
      });
    }

    return route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([]),
    });
  });
}

test.describe('Public pages automated accessibility evidence (A11Y-01)', () => {
  test.beforeEach(async ({ page }) => mockPublicApis(page));

  for (const pageCase of PUBLIC_PAGE_CASES) {
    test(`${pageCase.name} has no serious or critical axe violations`, async ({ page }) => {
      await page.goto(pageCase.path);
      await expect(page.getByRole('heading', { name: pageCase.heading }).first()).toBeVisible();
      await runA11yScan(page, pageCase.name);
    });
  }

  test('footer describes implemented accessibility features without a compliance claim', async ({ page }) => {
    await page.goto('/');
    const footer = page.getByRole('contentinfo');
    await expect(footer).toContainText(
      'Accessibility features include keyboard navigation, text-size controls, focus indicators, and screen-reader labels.',
    );
    await expect(footer).not.toContainText(/WCAG.*(?:compliant|certified)|fully accessible/i);

    const initialRootSize = await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
    await page.getByRole('button', { name: 'Increase text size' }).click();
    await expect(page.getByRole('toolbar', { name: 'Text size controls' })).toContainText('large');
    await expect.poll(
      () => page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize)),
    ).toBeGreaterThan(initialRootSize);
  });
});

// ---------------------------------------------------------------------------
// ADMIN PAGES
// ---------------------------------------------------------------------------
test.describe('Admin pages automated accessibility evidence (A11Y-01)', () => {
  test.beforeAll(() => {
    requireE2EAdminCredentials();
  });

  test('Analytics Dashboard has no serious or critical axe violations', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('h2#capture-heading')).toBeVisible();
    await loginAsAdmin(page);

    await page.goto('/analytics-dashboard');
    await expect(page.getByRole('heading', { name: 'Analytics Dashboard' })).toBeVisible();
    await runA11yScan(page, 'Analytics Dashboard');
  });

  test('Schedule Management has no serious or critical axe violations', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('h2#capture-heading')).toBeVisible();
    await loginAsAdmin(page);

    await page.getByText('Manage Schedules', { exact: false }).first().click();
    const scheduleHeading = page.getByRole('heading', { name: 'Schedule Management' });
    await expect(scheduleHeading).toBeVisible();
    await runA11yScan(page, 'Schedule Management');
  });

  test('Admin Inspections has no serious or critical axe violations', async ({ page }) => {
    await page.goto('/admin-inspections');
    await loginAsAdmin(page);
    await page.goto('/admin-inspections');

    const adminPanel = page.getByRole('heading', { name: 'Admin Panel' });
    await expect(adminPanel).toBeVisible();
    await runA11yScan(page, 'Admin Inspections');
  });
});
