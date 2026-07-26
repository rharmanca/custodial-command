import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { injectAxe } from 'axe-playwright';

import { APP_ROUTES } from '@/navigation/appRoutes';
import {
  createQuickCapture,
  deleteInspection,
  loginAsAdmin,
  type CreatedQuickCapture,
} from './fixtures/api';
import { NOT_FOUND_CASE, PAGE_CASES, type PageCase } from './page-matrix';

test.use({ serviceWorkers: 'block' });

interface BrowserErrors {
  console: string[];
  page: string[];
}

function captureBrowserErrors(page: Page): BrowserErrors {
  const errors: BrowserErrors = { console: [], page: [] };

  page.on('console', message => {
    if (message.type() === 'error') {
      errors.console.push(message.text());
    }
  });
  page.on('pageerror', error => {
    errors.page.push(error.message);
  });

  return errors;
}

async function installAdminSessionBeforeNavigation(page: Page, sessionToken: string): Promise<void> {
  await page.addInitScript(token => {
    localStorage.setItem('admin-session-token', token);
    localStorage.setItem('adminToken', token);
  }, sessionToken);
}

async function assertNoHorizontalOverflow(page: Page): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
      ),
    )
    .toBe(true);
}

async function assertFinalMainControlClearsBottomNavigation(page: Page): Promise<void> {
  const result = await page.evaluate(async () => {
    const selector = [
      'a[href]',
      'button:not([disabled])',
      'input:not([disabled])',
      'select:not([disabled])',
      'textarea:not([disabled])',
      '[tabindex]:not([tabindex="-1"])',
    ].join(',');
    const main = document.querySelector('main');
    if (!main) {
      return null;
    }
    const controls = Array.from(main.querySelectorAll<HTMLElement>(selector)).filter(
      element => {
        const style = window.getComputedStyle(element);
        return (
          style.display !== 'none' &&
          style.visibility !== 'hidden' &&
          element.getClientRects().length > 0
        );
      },
    );
    const control = controls.at(-1);
    if (!control) {
      return null;
    }

    control.focus();
    control.scrollIntoView({ block: 'nearest' });
    await new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

    const fixedBottomNavigation = Array.from(
      document.querySelectorAll<HTMLElement>('nav'),
    ).find(navigation => {
      const rect = navigation.getBoundingClientRect();
      return window.getComputedStyle(navigation).position === 'fixed' && rect.height > 0;
    });
    const controlRect = control.getBoundingClientRect();
    const navigationTop = fixedBottomNavigation?.getBoundingClientRect().top ?? window.innerHeight;

    return {
      controlBottom: controlRect.bottom,
      controlName:
        control.getAttribute('aria-label') ?? control.textContent?.trim() ?? control.tagName.toLowerCase(),
      navigationTop,
    };
  });

  expect(result, 'Each page needs a visible focusable control in its main content').not.toBeNull();
  expect(
    result!.controlBottom,
    `Final main control "${result!.controlName}" must remain above the fixed bottom navigation`,
  ).toBeLessThanOrEqual(result!.navigationTop + 1);
}

async function assertNoSeriousOrCriticalAxeViolations(page: Page): Promise<void> {
  await injectAxe(page);
  const blockingViolations = await page.evaluate(async () => {
    const results = await (window as typeof window & {
      axe: {
        run: (root: Document) => Promise<{
          violations: Array<{ id: string; impact: string | null; help: string }>;
        }>;
      };
    }).axe.run(document);
    return results.violations.filter(
      (violation: { id: string; impact: string | null; help: string }) =>
        violation.impact === 'serious' || violation.impact === 'critical',
    );
  });

  expect(
    blockingViolations,
    blockingViolations
      .map(
        (violation: { id: string; impact: string | null; help: string }) =>
          `${violation.impact}: ${violation.id} — ${violation.help}`,
      )
      .join('\n'),
  ).toEqual([]);
}

async function preparePageCase(
  page: Page,
  request: APIRequestContext,
  pageCase: PageCase,
): Promise<{ created?: CreatedQuickCapture; sessionToken?: string }> {
  let sessionToken: string | undefined;
  if (pageCase.auth === 'admin' || pageCase.seed === 'pending-inspection') {
    sessionToken = await loginAsAdmin(request);
  }
  if (pageCase.auth === 'admin') {
    await installAdminSessionBeforeNavigation(page, sessionToken!);
  }

  const created =
    pageCase.seed === 'pending-inspection'
      ? await createQuickCapture(request)
      : undefined;

  return { created, sessionToken };
}

async function verifyRenderedPage(page: Page, pageCase: Pick<PageCase, 'heading' | 'path'>) {
  const response = await page.goto(pageCase.path);
  expect(response?.ok(), `Expected ${pageCase.path} to return a successful document`).toBe(true);
  await expect(page.getByRole('heading', { name: pageCase.heading })).toBeVisible();
  await assertNoHorizontalOverflow(page);
  await assertFinalMainControlClearsBottomNavigation(page);
  await assertNoSeriousOrCriticalAxeViolations(page);
}

test('page matrix covers every active canonical route exactly once', () => {
  const matrixPaths = PAGE_CASES.map(pageCase => pageCase.path);
  expect(matrixPaths).toHaveLength(Object.keys(APP_ROUTES).length);
  expect(new Set(matrixPaths).size).toBe(matrixPaths.length);
  expect(new Set(matrixPaths)).toEqual(new Set(Object.values(APP_ROUTES)));
});

for (const pageCase of PAGE_CASES) {
  test(`${pageCase.name} renders without critical browser regressions`, async ({ page, request }) => {
    const browserErrors = captureBrowserErrors(page);
    const prepared = await preparePageCase(page, request, pageCase);

    try {
      await verifyRenderedPage(page, pageCase);
      expect(browserErrors.page, 'Unexpected uncaught page errors').toEqual([]);
      expect(browserErrors.console, 'Unexpected browser console errors').toEqual([]);
    } finally {
      if (prepared.created && prepared.sessionToken) {
        await deleteInspection(request, prepared.created.id, prepared.sessionToken);
      }
    }
  });
}

test('unknown URL renders the friendly Not Found page', async ({ page }) => {
  const browserErrors = captureBrowserErrors(page);
  await verifyRenderedPage(page, NOT_FOUND_CASE);
  await expect(page.getByRole('button', { name: 'Return Home' })).toBeVisible();
  expect(browserErrors.page, 'Unexpected uncaught page errors').toEqual([]);
  expect(browserErrors.console, 'Unexpected browser console errors').toEqual([]);
});
