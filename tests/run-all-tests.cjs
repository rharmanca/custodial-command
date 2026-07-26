#!/usr/bin/env node

const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const TESTS_DIR = __dirname;

const SUITES = [
  {
    name: 'E2E journey',
    command: process.execPath,
    args: [path.join(TESTS_DIR, 'e2e-user-journey.test.cjs')],
    reportPath: path.join(TESTS_DIR, 'journey-test-report.json'),
  },
  {
    name: 'Performance',
    command: process.execPath,
    args: [path.join(TESTS_DIR, 'performance.test.cjs')],
    reportPath: path.join(TESTS_DIR, 'performance-test-report.json'),
  },
  {
    name: 'Security',
    command: process.execPath,
    args: [path.join(TESTS_DIR, 'security.test.cjs')],
    reportPath: path.join(TESTS_DIR, 'security-test-report.json'),
  },
  {
    name: 'Mobile/PWA',
    command: process.execPath,
    args: [path.join(TESTS_DIR, 'mobile-pwa.test.cjs')],
    reportPath: path.join(TESTS_DIR, 'mobile-pwa-test-report.json'),
  },
];

function createChildEnvironment(overrides = {}, parentEnvironment = process.env) {
  const targetUrl =
    overrides.TEST_URL ||
    overrides.BASE_URL ||
    parentEnvironment.TEST_URL ||
    parentEnvironment.BASE_URL ||
    'http://localhost:5000';

  return {
    ...parentEnvironment,
    ...overrides,
    TEST_URL: targetUrl,
    BASE_URL: targetUrl,
  };
}

function createSpawnOptions(overrides = {}, parentEnvironment = process.env) {
  return {
    cwd: path.resolve(TESTS_DIR, '..'),
    encoding: 'utf8',
    env: createChildEnvironment(overrides, parentEnvironment),
    maxBuffer: 20 * 1024 * 1024,
    shell: false,
    stdio: 'pipe',
    windowsHide: true,
  };
}

function evaluateSuiteResult(suite, execution, suiteStartedAt) {
  const reasons = [];
  let report = null;
  let executed = 0;
  let passed = 0;
  let failed = 0;
  let skipped = 0;

  if (execution.error) reasons.push(`spawn error: ${execution.error.message}`);
  if (execution.status !== 0) reasons.push(`exit code ${execution.status}`);

  if (!fs.existsSync(suite.reportPath)) {
    reasons.push(`report missing: ${suite.reportPath}`);
  } else {
    try {
      const reportStat = fs.statSync(suite.reportPath);
      if (reportStat.mtimeMs <= suiteStartedAt) {
        reasons.push('report is stale');
      }
      report = JSON.parse(fs.readFileSync(suite.reportPath, 'utf8'));
      executed = Number(report.summary?.total ?? 0);
      passed = Number(report.summary?.passed ?? 0);
      failed = Number(report.summary?.failed ?? 0);
      skipped = Number(report.summary?.skipped ?? 0);
    } catch (error) {
      reasons.push(`report invalid: ${error.message}`);
    }
  }

  if (report && executed <= 0) reasons.push('no tests executed');
  if (report && passed !== executed) reasons.push(`${passed}/${executed} tests passed`);
  if (report && failed > 0) reasons.push(`${failed} failed`);
  if (report && skipped > 0) reasons.push(`${skipped} skipped`);

  return {
    name: suite.name,
    status: reasons.length === 0 ? 'passed' : 'failed',
    executed,
    passed,
    failed,
    skipped,
    exitCode: execution.status,
    reasons,
    reportPath: suite.reportPath,
  };
}

function runSuite(suite, environment = {}) {
  console.log(`\n${'='.repeat(72)}\nRUNNING: ${suite.name}\n${'='.repeat(72)}`);
  if (!suite.reportPath) {
    throw new Error(`${suite.name} must define exactly one reportPath`);
  }

  fs.rmSync(suite.reportPath, { force: true });
  const suiteStartedAt = Date.now();
  const execution = spawnSync(
    suite.command,
    suite.args,
    createSpawnOptions(environment),
  );

  if (execution.stdout) process.stdout.write(execution.stdout);
  if (execution.stderr) process.stderr.write(execution.stderr);

  const result = evaluateSuiteResult(suite, execution, suiteStartedAt);
  const label = result.status === 'passed' ? 'PASS' : 'FAIL';
  console.log(
    `${label}: ${suite.name} — executed=${result.executed}, passed=${result.passed}, failed=${result.failed}, skipped=${result.skipped}`,
  );
  if (result.reasons.length > 0) {
    console.log(`  ${result.reasons.join('; ')}`);
  }
  return result;
}

function summarizeResults(results) {
  const totals = results.reduce(
    (summary, result) => ({
      suites: summary.suites + 1,
      passedSuites: summary.passedSuites + (result.status === 'passed' ? 1 : 0),
      failedSuites: summary.failedSuites + (result.status === 'failed' ? 1 : 0),
      executed: summary.executed + result.executed,
      passed: summary.passed + result.passed,
      failed: summary.failed + result.failed,
      skipped: summary.skipped + result.skipped,
    }),
    { suites: 0, passedSuites: 0, failedSuites: 0, executed: 0, passed: 0, failed: 0, skipped: 0 },
  );

  const valid =
    totals.suites > 0 &&
    totals.passedSuites === totals.suites &&
    totals.failedSuites === 0 &&
    totals.executed > 0 &&
    totals.passed === totals.executed &&
    totals.failed === 0 &&
    totals.skipped === 0;

  return { ...totals, valid, exitCode: valid ? 0 : 1 };
}

function runAllSuites(environment = {}) {
  const childEnvironment = createChildEnvironment(environment);
  const target = new URL(childEnvironment.TEST_URL);
  const loopbackHosts = new Set(['127.0.0.1', 'localhost', '[::1]']);
  if (target.protocol !== 'http:' || !loopbackHosts.has(target.hostname)) {
    throw new Error('Refusing to run mutating tests against production or any external target');
  }

  const results = SUITES.map(suite => runSuite(suite, environment));
  const summary = summarizeResults(results);

  console.log(`\n${'='.repeat(72)}\nCOMPREHENSIVE TEST SUMMARY\n${'='.repeat(72)}`);
  console.log(`Suites: ${summary.passedSuites}/${summary.suites} passed; ${summary.failedSuites} failed`);
  console.log(
    `Tests: ${summary.passed}/${summary.executed} passed; ${summary.failed} failed; ${summary.skipped} skipped`,
  );
  console.log(`Validation: ${summary.valid ? 'PASS' : 'FAIL'}`);

  fs.writeFileSync(
    path.join(TESTS_DIR, 'master-test-report.json'),
    JSON.stringify(
      {
        timestamp: new Date().toISOString(),
        baseUrl: childEnvironment.TEST_URL,
        summary,
        suiteResults: results,
      },
      null,
      2,
    ),
  );

  return { results, summary };
}

if (require.main === module) {
  try {
    const { summary } = runAllSuites();
    process.exitCode = summary.exitCode;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

module.exports = {
  SUITES,
  createChildEnvironment,
  createSpawnOptions,
  evaluateSuiteResult,
  runSuite,
  runAllSuites,
  summarizeResults,
};
