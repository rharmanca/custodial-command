import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

const root = resolve(import.meta.dirname, '../..');

function read(relativePath: string): string {
  return readFileSync(resolve(root, relativePath), 'utf8');
}

describe('CI workflow contracts', () => {
  it('runs Playwright against a disposable local PostgreSQL stack', () => {
    const workflow = read('.github/workflows/playwright-ci.yml');

    expect(workflow).toContain('image: postgres:16');
    expect(workflow).toContain('POSTGRES_DB: custodial_test');
    expect(workflow).toContain('node-version: \'20\'');
    expect(workflow).toContain(
      'TEST_DATABASE_URL: postgresql://postgres:postgres@127.0.0.1:5432/custodial_test',
    );
    expect(workflow).not.toContain('postgres:***@');
    expect(workflow).not.toContain('name: Build application');
    expect(workflow).toContain('npm run test:all');
    expect(workflow).toContain('playwright install --with-deps chromium firefox webkit');
    expect(workflow).not.toContain('railway.app');
  });

  it('runs Lighthouse against the guarded local app without npm start or global installs', () => {
    const workflow = read('.github/workflows/lighthouse-ci.yml');

    expect(workflow).toContain('image: postgres:16');
    expect(workflow).toContain('node-version: \'20\'');
    expect(workflow).toContain(
      'TEST_DATABASE_URL: postgresql://postgres:postgres@127.0.0.1:5432/custodial_test',
    );
    expect(workflow).not.toContain('postgres:***@');
    expect(workflow).not.toContain('name: Build application');
    expect(workflow).toContain('playwright install --with-deps chromium');
    expect(workflow).toContain('npm run lighthouse:managed');
    expect(workflow).not.toContain('npm run test:serve');
    expect(workflow).not.toContain('npm start');
    expect(workflow).not.toContain('npm install -g');
    expect(workflow).not.toContain('railway.app');
  });

  it('uses an executable CommonJS Lighthouse config with truthful local gates', () => {
    const configPath = resolve(root, 'lighthouserc.cjs');

    expect(existsSync(configPath)).toBe(true);
    expect(existsSync(resolve(root, 'lighthouserc.js'))).toBe(false);

    const config = read('lighthouserc.cjs');
    const runner = read('scripts/run-lighthouse-ci.mjs');
    expect(config).toContain("'http://127.0.0.1:5000/'");
    expect(config).toContain('numberOfRuns: 3');
    expect(config).not.toContain('staticDistDir');
    expect(config).not.toMatch(/AAA compliance/i);
    expect(config).toContain("'categories:performance': ['error', { minScore: 0.9 }]");
    expect(config).toContain("'categories:accessibility': ['error', { minScore: 0.95 }]");
    expect(config).toContain("'largest-contentful-paint': ['error', { maxNumericValue: 2500 }]");
    expect(config).toContain("'cumulative-layout-shift': ['error', { maxNumericValue: 0.1 }]");
    expect(runner).toContain("'--numberOfRuns=1'");
    expect(runner).toContain("run > 0 ? ['--additive'] : []");
  });

  it('exposes fail-closed aggregate and Lighthouse npm commands', () => {
    const packageJson = JSON.parse(read('package.json')) as {
      scripts?: Record<string, string>;
    };

    const scripts = packageJson.scripts ?? {};
    expect(scripts['test:all']).toContain('test:unit:coverage');
    expect(scripts['test:comprehensive']).toBe('npm run test:all');
    expect(scripts['test:api']).toBe('node tests/run-all-tests.cjs');
    expect(scripts['test:all']).toContain('scripts/run-with-test-server.ts');
    expect(scripts['test:all']).not.toContain('start-server-and-test');
    expect(scripts['test:serve']).toBe('node --import tsx scripts/start-test-server.ts');
    expect(scripts['test:all:running']).toContain('npm run test:api');
    expect(scripts['test:all:running']).not.toContain('npm run test:forms');
    expect(scripts['test:all:running']).toContain('npm run ui:test:required');
    expect(scripts['test:all:running']).toContain('npm run lighthouse:ci');
    expect(scripts['lighthouse:ci']).toContain('run-lighthouse-ci.mjs');
    expect(scripts['prelighthouse:managed']).toBe('npm run build');
    expect(scripts['lighthouse:managed']).toContain('scripts/run-with-test-server.ts lighthouse:ci');
    expect(scripts['lighthouse:ci']).not.toContain('npx');
    expect(scripts['test:production']).toBe('npm run ui:test:production:smoke');
    expect(scripts['ui:test:production']).toBe('npm run ui:test:production:smoke');
    expect(scripts['ui:test:production:smoke']).toBe(
      'node scripts/run-production-smoke.mjs',
    );

    const productionSmokeRunner = read('scripts/run-production-smoke.mjs');
    expect(productionSmokeRunner).toContain('process.env.PUBLIC_APP_ORIGIN');
    expect(productionSmokeRunner).toContain('production-smoke.spec.ts');
    expect(productionSmokeRunner).toContain('--project=chromium-desktop');
    expect(productionSmokeRunner).toContain("ALLOW_PRODUCTION_TESTS: 'true'");
  });
});
