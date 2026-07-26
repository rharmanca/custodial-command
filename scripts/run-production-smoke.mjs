#!/usr/bin/env node

import { spawn } from 'node:child_process';
import { resolve } from 'node:path';

function getConfiguredProductionOrigin() {
  const rawOrigin = process.env.PUBLIC_APP_ORIGIN?.trim();
  if (!rawOrigin) {
    throw new Error('PUBLIC_APP_ORIGIN is required for production smoke tests');
  }

  let url;
  try {
    url = new URL(rawOrigin);
  } catch {
    throw new Error('PUBLIC_APP_ORIGIN must be a valid URL');
  }

  if (url.protocol !== 'https:' || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('PUBLIC_APP_ORIGIN must be an HTTPS origin without a path');
  }

  return url.origin;
}

let productionOrigin;
try {
  productionOrigin = getConfiguredProductionOrigin();
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Invalid production smoke configuration');
  process.exit(1);
}

const executable = resolve(
  process.cwd(),
  'node_modules',
  '.bin',
  process.platform === 'win32' ? 'playwright.cmd' : 'playwright',
);
const child = spawn(
  executable,
  [
    'test',
    'tests/ui/production-smoke.spec.ts',
    '--project=chromium-desktop',
  ],
  {
    env: {
      ...process.env,
      ALLOW_PRODUCTION_TESTS: 'true',
      TEST_URL: productionOrigin,
    },
    stdio: 'inherit',
  },
);

child.on('error', () => {
  console.error('Unable to start the local Playwright executable');
  process.exitCode = 1;
});
child.on('exit', code => {
  process.exitCode = code ?? 1;
});
