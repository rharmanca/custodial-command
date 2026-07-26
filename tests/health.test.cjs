#!/usr/bin/env node

const assert = require('node:assert/strict');
const test = require('node:test');

const { BASE_URL, request } = require('./http-suite-utils.cjs');

test('local health endpoint reports an operational connected database', async () => {
  const response = await request('/health');

  assert.equal(response.status, 200, `GET ${BASE_URL}/health returned HTTP ${response.status}`);
  assert.equal(response.data?.status, 'ok');
  assert.equal(response.data?.database, 'connected');
});
