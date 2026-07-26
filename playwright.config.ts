import { defineConfig, devices } from '@playwright/test';
import { serverOperationalConfig } from './server/config/operationalConfig';

const DEFAULT_BASE_URL = 'http://127.0.0.1:5000';
const APPROVED_PRODUCTION_ORIGIN = serverOperationalConfig.publicAppOrigin;

export function assertPlaywrightTargetAllowed(
  target: string,
  allowProductionTests: boolean,
  approvedProductionOrigin: string = APPROVED_PRODUCTION_ORIGIN,
): void {
  const targetURL = new URL(target);
  const isLoopbackTarget = ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(
    targetURL.hostname,
  );

  if (isLoopbackTarget) {
    return;
  }

  if (targetURL.origin !== new URL(approvedProductionOrigin).origin || !allowProductionTests) {
    throw new Error(
      'Refusing to run Playwright against a non-local target unless it is the approved production origin and ALLOW_PRODUCTION_TESTS=true',
    );
  }
}

export function getPlaywrightTestMatch(
  target: string,
  approvedProductionOrigin: string = APPROVED_PRODUCTION_ORIGIN,
): string {
  return new URL(target).origin === new URL(approvedProductionOrigin).origin
    ? '**/production-smoke.spec.ts'
    : '**/*.spec.ts';
}

const externallyManagedURL = process.env.TEST_URL?.trim();
const baseURL = externallyManagedURL || DEFAULT_BASE_URL;
assertPlaywrightTargetAllowed(baseURL, process.env.ALLOW_PRODUCTION_TESTS === 'true');

export default defineConfig({
  testDir: './tests',
  testMatch: getPlaywrightTestMatch(baseURL),
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'ui-test-report' }]],
  webServer: externallyManagedURL
    ? undefined
    : {
        command: 'npm run test:serve',
        url: `${DEFAULT_BASE_URL}/health`,
        reuseExistingServer: !process.env.CI,
        timeout: 180_000,
      },
  use: {
    baseURL,
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure'
  },
  projects: [
    {
      name: 'chromium-desktop',
      use: { ...devices['Desktop Chrome'] }
    },
    {
      name: 'chromium-tablet',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 768, height: 1024 },
      }
    },
    {
      name: 'chromium-mobile',
      use: { ...devices['Pixel 7'] }
    },
    {
      name: 'firefox-smoke',
      grep: /@smoke/,
      use: { ...devices['Desktop Firefox'] }
    },
    {
      name: 'webkit-smoke',
      grep: /@smoke/,
      use: { ...devices['iPhone 13'] }
    }
  ]
});


