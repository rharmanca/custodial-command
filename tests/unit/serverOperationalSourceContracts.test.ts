import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

function readSource(relativePath: string): string {
  return readFileSync(resolve(repoRoot, relativePath), 'utf8');
}

describe('server operational configuration source contracts', () => {
  it('routes CORS decisions through the centralized allowed-origin contract', () => {
    const source = readSource('server/security.ts');

    expect(source).toContain('serverOperationalConfig.allowedOrigins');
    expect(source).not.toContain('process.env.RAILWAY_PUBLIC_DOMAIN');
    expect(source).not.toMatch(/allowedOrigins\.push\(["']https:/);
  });

  it('routes notification delivery and review links through server-only configuration', () => {
    const source = readSource('server/notificationService.ts');

    expect(source).toContain('serverOperationalConfig.notifications.recipient');
    expect(source).toContain('serverOperationalConfig.notifications.from');
    expect(source).toContain('serverOperationalConfig.notifications.reviewUrl');
    expect(source).not.toMatch(
      /const ALERT_RECIPIENT\s*=\s*process\.env\.ALERT_RECIPIENT/,
    );
    expect(source).not.toMatch(/href=["']https:\/\//);
  });

  it('uses configured public origin for Playwright production safeguards', () => {
    const source = readSource('playwright.config.ts');

    expect(source).toContain('serverOperationalConfig.publicAppOrigin');
    expect(source).not.toMatch(
      /APPROVED_PRODUCTION_ORIGIN\s*=\s*["']https:\/\//,
    );
  });

  it('keeps mutating HTTP suites loopback-only without embedded production origins', () => {
    const suitePaths = [
      'tests/e2e-user-journey.test.cjs',
      'tests/mobile-pwa.test.cjs',
      'tests/performance.test.cjs',
      'tests/security.test.cjs',
    ] as const;

    for (const suitePath of suitePaths) {
      const source = readSource(suitePath);
      expect(source, suitePath).toContain("require('./http-suite-utils.cjs')");
      expect(source, suitePath).not.toContain('PRODUCTION_URL');
      expect(source, suitePath).not.toContain('ALLOW_PRODUCTION_TESTS');
    }
  });

  it('requires monitoring targets through environment configuration or loopback', () => {
    const source = readSource('scripts/monitor-health.mjs');

    expect(source).toContain('process.env.MONITOR_URL');
    expect(source).toContain('process.env.PUBLIC_APP_ORIGIN');
    expect(source).not.toMatch(/const BASE_URL\s*=\s*["']https:\/\//);
  });

  it('documents neutral deployment configuration without organization-specific contacts', () => {
    const source = readSource('.env.example');

    expect(source).toContain('PUBLIC_APP_ORIGIN=http://localhost:5000');
    expect(source).toContain('ALLOWED_ORIGINS=http://localhost:5000,http://localhost:5173');
    expect(source).toContain('MONITOR_URL=http://localhost:5000');
    expect(source).toContain('VITE_APP_NAME=Custodial Command');
    expect(source).toContain('VITE_ORGANIZATION_NAME=');
    expect(source).toContain('VITE_APP_HEADER=Custodial Command');
    expect(source).toContain('VITE_SCHOOL_LABEL=School');
    expect(source).toContain(
      'VITE_SCHOOLS_JSON=[{"value":"main-campus","label":"Main Campus"}]',
    );
    expect(source).toContain('VITE_FEATURED_SCHOOLS=');
    expect(source).toContain('NOTIFICATION_FROM=Custodial Command <notifications@example.org>');
    expect(source).toMatch(/^ALERT_RECIPIENT=alerts@example\.org$/m);
  });

  it('runs production smoke tests only against the configured public origin', () => {
    const packageJson = JSON.parse(readSource('package.json')) as {
      scripts: Record<string, string>;
    };
    const runnerSource = readSource('scripts/run-production-smoke.mjs');

    expect(packageJson.scripts['ui:test:production:smoke']).toBe(
      'node scripts/run-production-smoke.mjs',
    );
    expect(runnerSource).toContain('process.env.PUBLIC_APP_ORIGIN');
    expect(runnerSource).not.toMatch(/https:\/\//);
  });
});
