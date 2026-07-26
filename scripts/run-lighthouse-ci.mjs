import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';

const require = createRequire(import.meta.url);
const candidates = [
  process.env.CHROME_PATH,
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  process.platform === 'win32' ? 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe' : undefined,
  process.platform === 'win32' ? 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe' : undefined,
  process.platform === 'win32' ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : undefined,
  process.platform === 'win32' ? 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe' : undefined,
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
];

try {
  const { chromium } = require('@playwright/test');
  candidates.unshift(chromium.executablePath());
} catch {
  // The explicit/system candidates remain available when Playwright is absent.
}

const chromePath = candidates.find((candidate) => candidate && existsSync(candidate));
if (!chromePath) {
  console.error('No Chromium-family browser was found. Install Playwright Chromium or set CHROME_PATH.');
  process.exit(1);
}

console.log(`Lighthouse browser: ${chromePath}`);

const browserPort = 9224;
const lhciCli = resolve('node_modules', '@lhci', 'cli', 'src', 'cli.js');
const baseArgs = process.argv.slice(2);
const configArg = baseArgs.find((arg) => arg.startsWith('--config='));
const configPath = configArg?.slice('--config='.length) || './lighthouserc.cjs';
const config = require(resolve(configPath));
const numberOfRuns = Number(config.ci?.collect?.numberOfRuns || 3);

function startBrowser() {
  const profile = mkdtempSync(join(tmpdir(), 'custodial-lighthouse-'));
  const child = spawn(
    chromePath,
    [
      '--headless=new',
      '--disable-default-apps',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--no-first-run',
      '--no-sandbox',
      `--remote-debugging-port=${browserPort}`,
      `--user-data-dir=${profile}`,
      'about:blank',
    ],
    { stdio: 'ignore' },
  );

  return { child, profile };
}

async function waitForBrowser(browser) {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (browser.exitCode !== null) {
      throw new Error(`Chromium exited before Lighthouse connected (exit ${browser.exitCode})`);
    }

    try {
      const response = await fetch(`http://127.0.0.1:${browserPort}/json/version`);
      if (response.ok) return;
    } catch {
      // Browser startup races are expected during this bounded readiness wait.
    }

    await new Promise((resolveDelay) => setTimeout(resolveDelay, 250));
  }

  throw new Error('Chromium did not open its debugging port within 15 seconds');
}

async function stopBrowser(browser, browserProfile) {
  if (browser.exitCode === null) {
    if (process.platform === 'win32') {
      spawnSync('taskkill.exe', ['/PID', String(browser.pid), '/T', '/F'], {
        stdio: 'ignore',
      });
    } else {
      browser.kill('SIGTERM');
    }
  }

  await new Promise((resolveDelay) => setTimeout(resolveDelay, 1000));

  try {
    rmSync(browserProfile, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });
  } catch (error) {
    console.warn(`Could not remove Lighthouse browser profile: ${error.message}`);
  }
}

function runLhci(command, args, extraEnv = {}) {
  const result = spawnSync(process.execPath, [lhciCli, command, ...args], {
    cwd: process.cwd(),
    env: { ...process.env, CHROME_PATH: chromePath, ...extraEnv },
    stdio: 'inherit',
    shell: false,
  });

  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`lhci ${command} failed with exit code ${result.status ?? 1}`);
  }
}

try {
  for (let run = 0; run < numberOfRuns; run += 1) {
    console.log(`Starting isolated Lighthouse collection ${run + 1} of ${numberOfRuns}`);
    const { child, profile } = startBrowser();

    try {
      await waitForBrowser(child);
      runLhci(
        'collect',
        [
          ...baseArgs,
          '--numberOfRuns=1',
          ...(run > 0 ? ['--additive'] : []),
        ],
        { LIGHTHOUSE_CHROME_PORT: String(browserPort) },
      );
    } finally {
      await stopBrowser(child, profile);
    }
  }

  runLhci('assert', baseArgs);
  runLhci('upload', baseArgs);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}

process.exit(0);
