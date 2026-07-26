import { spawnSync } from 'node:child_process';

import { requireTestDatabaseUrl } from './testEnvironment.js';

const databaseUrl = requireTestDatabaseUrl();
const npmExecPath = process.env.npm_execpath;
const command = npmExecPath ? process.execPath : process.platform === 'win32' ? 'npm.cmd' : 'npm';
const args = npmExecPath ? [npmExecPath, 'run', 'db:push'] : ['run', 'db:push'];
const result = spawnSync(command, args, {
  stdio: 'inherit',
  shell: process.platform === 'win32' && !npmExecPath,
  env: {
    ...process.env,
    DATABASE_URL: databaseUrl,
    NODE_ENV: 'test',
  },
});

if (result.error) {
  throw result.error;
}

process.exitCode = result.status ?? 1;
