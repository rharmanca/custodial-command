import { spawn, type ChildProcess } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

import {
  requireE2EAdminCredentials,
  requireTestDatabaseUrl,
} from './testEnvironment';

const HEALTH_TIMEOUT_MS = 60_000;
const SHUTDOWN_TIMEOUT_MS = 10_000;

function waitForExit(child: ChildProcess): Promise<number> {
  if (child.exitCode !== null) {
    return Promise.resolve(child.exitCode);
  }

  return new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', code => resolve(code ?? 1));
  });
}

async function stopChild(child: ChildProcess | undefined): Promise<void> {
  if (!child || child.exitCode !== null) {
    return;
  }

  child.kill('SIGTERM');
  const exited = await Promise.race([
    waitForExit(child).then(() => true),
    delay(SHUTDOWN_TIMEOUT_MS).then(() => false),
  ]);

  if (!exited && child.exitCode === null) {
    child.kill('SIGKILL');
    await waitForExit(child);
  }
}

async function waitForHealth(url: string, server: ChildProcess): Promise<void> {
  const deadline = Date.now() + HEALTH_TIMEOUT_MS;
  let lastError = 'health endpoint did not respond';

  while (Date.now() < deadline) {
    if (server.exitCode !== null) {
      throw new Error(`Disposable test server exited before becoming ready (code ${server.exitCode})`);
    }

    try {
      const response = await fetch(`${url}/health`, { signal: AbortSignal.timeout(2_000) });
      const body = (await response.json()) as { status?: string; database?: string };
      if (response.ok && body.status === 'ok' && body.database === 'connected') {
        return;
      }
      lastError = `health returned HTTP ${response.status}, status=${body.status}, database=${body.database}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }

    await delay(500);
  }

  throw new Error(`Disposable test server was not healthy within ${HEALTH_TIMEOUT_MS}ms: ${lastError}`);
}

const testScript = process.argv[2]?.trim();
if (!testScript) {
  throw new Error('Usage: run-with-test-server.ts <npm-script-name>');
}

const databaseUrl = requireTestDatabaseUrl();
requireE2EAdminCredentials();

const port = process.env.TEST_PORT?.trim() || '5000';
const targetUrl = `http://127.0.0.1:${port}`;
const npmExecPath = process.env.npm_execpath;
if (!npmExecPath) {
  throw new Error('npm_execpath is required; run this orchestrator through an npm script');
}

const environment = {
  ...process.env,
  DATABASE_URL: databaseUrl,
  TEST_PORT: port,
  TEST_URL: targetUrl,
  BASE_URL: targetUrl,
};

let server: ChildProcess | undefined;
let tests: ChildProcess | undefined;
let interruptedExitCode: number | undefined;

const handleSignal = (exitCode: number) => {
  interruptedExitCode = exitCode;
  tests?.kill('SIGTERM');
  server?.kill('SIGTERM');
};

process.once('SIGINT', () => handleSignal(130));
process.once('SIGTERM', () => handleSignal(143));

try {
  server = spawn(process.execPath, ['--import', 'tsx', 'scripts/start-test-server.ts'], {
    cwd: process.cwd(),
    env: environment,
    stdio: 'inherit',
    windowsHide: true,
  });

  await waitForHealth(targetUrl, server);

  tests = spawn(process.execPath, [npmExecPath, 'run', testScript], {
    cwd: process.cwd(),
    env: environment,
    stdio: 'inherit',
    windowsHide: true,
  });

  const testExitCode = await waitForExit(tests);
  process.exitCode = interruptedExitCode ?? testExitCode;
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = interruptedExitCode ?? 1;
} finally {
  await stopChild(tests);
  await stopChild(server);
}
