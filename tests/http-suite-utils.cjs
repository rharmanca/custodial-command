const http = require('http');
const https = require('https');

const BASE_URL = process.env.TEST_URL || process.env.BASE_URL || 'http://localhost:5000';
const parsedBaseUrl = new URL(BASE_URL);
const loopbackHosts = new Set(['127.0.0.1', 'localhost', '[::1]']);

if (parsedBaseUrl.protocol !== 'http:' || !loopbackHosts.has(parsedBaseUrl.hostname)) {
  throw new Error('Refusing to run mutating HTTP suites against production or any external target');
}

function request(pathname, options = {}) {
  const url = new URL(pathname, BASE_URL);
  const client = url.protocol === 'https:' ? https : http;
  const body = options.body === undefined ? null : JSON.stringify(options.body);

  return new Promise((resolve, reject) => {
    const req = client.request(
      url,
      {
        method: options.method || 'GET',
        headers: {
          Accept: 'application/json',
          ...(body ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) } : {}),
          ...options.headers,
        },
        timeout: options.timeout || 15_000,
      },
      response => {
        let raw = '';
        response.setEncoding('utf8');
        response.on('data', chunk => {
          raw += chunk;
        });
        response.on('end', () => {
          let data = raw;
          if (raw && response.headers['content-type']?.includes('application/json')) {
            try {
              data = JSON.parse(raw);
            } catch {
              // Keep the raw body so a malformed JSON response becomes an assertion failure.
            }
          }
          resolve({ status: response.statusCode, headers: response.headers, data, raw });
        });
      },
    );

    req.on('error', reject);
    req.on('timeout', () => req.destroy(new Error(`Request timeout: ${url}`)));
    if (body) req.write(body);
    req.end();
  });
}

async function freshCsrf() {
  const response = await request('/api/csrf-token');
  const csrfToken = response.data?.csrfToken;
  const setCookie = response.headers['set-cookie']?.[0];
  const cookie = setCookie?.split(';', 1)[0];
  if (response.status !== 200 || !csrfToken || !cookie) {
    throw new Error(`CSRF setup failed: HTTP ${response.status}`);
  }
  return { csrfToken, cookie };
}

async function requestWithCsrf(pathname, options = {}) {
  const { csrfToken, cookie } = await freshCsrf();
  return request(pathname, {
    ...options,
    headers: {
      Cookie: cookie,
      'x-csrf-token': csrfToken,
      ...options.headers,
    },
  });
}

async function loginAdmin() {
  const username = process.env.E2E_ADMIN_USERNAME;
  const password = process.env.E2E_ADMIN_PASSWORD;
  if (!username || !password) {
    throw new Error('E2E_ADMIN_USERNAME and E2E_ADMIN_PASSWORD are required');
  }
  const response = await requestWithCsrf('/api/admin/login', {
    method: 'POST',
    body: { username, password },
  });
  if (response.status !== 200 || !response.data?.sessionToken) {
    throw new Error(`Admin login failed: HTTP ${response.status}`);
  }
  return response.data.sessionToken;
}

async function deleteInspection(id, token) {
  const response = await requestWithCsrf(`/api/inspections/${id}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (![200, 204].includes(response.status)) {
    throw new Error(`Inspection cleanup failed: HTTP ${response.status}`);
  }
}

function createRecorder() {
  const state = { total: 0, passed: 0, failed: 0, skipped: 0 };
  async function run(name, callback) {
    state.total += 1;
    try {
      await callback();
      state.passed += 1;
      console.log(`PASS: ${name}`);
    } catch (error) {
      state.failed += 1;
      console.error(`FAIL: ${name} — ${error.message}`);
    }
  }
  return { state, run };
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function printCompletion(marker, state) {
  console.log(
    `SUITE_COMPLETE ${marker} total=${state.total} passed=${state.passed} failed=${state.failed} skipped=${state.skipped}`,
  );
}

module.exports = {
  BASE_URL,
  assert,
  createRecorder,
  deleteInspection,
  freshCsrf,
  loginAdmin,
  printCompletion,
  request,
  requestWithCsrf,
};
