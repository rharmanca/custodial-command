import { describe, expect, it } from 'vitest';

import {
  requireE2EAdminCredentials,
  requireTestDatabaseUrl,
} from '../../scripts/testEnvironment';

describe('requireTestDatabaseUrl', () => {
  it('rejects a missing disposable database URL', () => {
    expect(() => requireTestDatabaseUrl({})).toThrow(
      'TEST_DATABASE_URL is required for disposable integration tests',
    );
  });

  it.each([
    'postgresql://user:password@localhost:5432/custodial',
    'postgresql://user:password@localhost:5432/contest',
    'postgresql://user:password@localhost:5432/testingground',
  ])('rejects a database name without a standalone test marker: %s', value => {
    expect(() => requireTestDatabaseUrl({ TEST_DATABASE_URL: value })).toThrow(
      /Refusing database/,
    );
  });

  it.each([
    'postgresql://user:password@localhost:5432/custodial_test',
    'postgresql://user:password@localhost:5432/test-custodial',
    'postgresql://user:password@localhost:5432/test',
  ])('accepts an unmistakably test-only database name: %s', value => {
    expect(requireTestDatabaseUrl({ TEST_DATABASE_URL: value })).toBe(value);
  });

  it('rejects non-test databases even when the legacy override is supplied', () => {
    const value = 'postgresql://user:***@localhost:5432/custodial';

    expect(() =>
      requireTestDatabaseUrl({ TEST_DATABASE_URL: value, ALLOW_NON_TEST_DATABASE: 'true' }),
    ).toThrow(/Refusing database/);
  });

  it('rejects malformed and non-PostgreSQL URLs before any command can run', () => {
    expect(() => requireTestDatabaseUrl({ TEST_DATABASE_URL: 'not-a-url' })).toThrow(
      /valid PostgreSQL URL/,
    );
    expect(() => requireTestDatabaseUrl({ TEST_DATABASE_URL: 'https://example.test/database' })).toThrow(
      /valid PostgreSQL URL/,
    );
  });
});

describe('requireE2EAdminCredentials', () => {
  it('rejects missing or blank test-admin credentials', () => {
    expect(() => requireE2EAdminCredentials({})).toThrow(
      'E2E_ADMIN_USERNAME and E2E_ADMIN_PASSWORD are required',
    );
    expect(() =>
      requireE2EAdminCredentials({ E2E_ADMIN_USERNAME: 'e2e-admin', E2E_ADMIN_PASSWORD: '  ' }),
    ).toThrow('E2E_ADMIN_USERNAME and E2E_ADMIN_PASSWORD are required');
  });

  it('returns trimmed credentials without providing a hard-coded fallback', () => {
    expect(
      requireE2EAdminCredentials({
        E2E_ADMIN_USERNAME: '  disposable-admin  ',
        E2E_ADMIN_PASSWORD: '  disposable-password  ',
      }),
    ).toEqual({ username: 'disposable-admin', password: 'disposable-password' });
  });
});
