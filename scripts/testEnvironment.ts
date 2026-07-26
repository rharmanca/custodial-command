type TestEnvironment = Record<string, string | undefined>;

export interface E2EAdminCredentials {
  username: string;
  password: string;
}

export function requireE2EAdminCredentials(
  env: TestEnvironment = process.env,
): E2EAdminCredentials {
  const username = env.E2E_ADMIN_USERNAME?.trim();
  const password = env.E2E_ADMIN_PASSWORD?.trim();

  if (!username || !password) {
    throw new Error(
      'E2E_ADMIN_USERNAME and E2E_ADMIN_PASSWORD are required for the disposable test server',
    );
  }

  return { username, password };
}

export function requireTestDatabaseUrl(env: TestEnvironment = process.env): string {
  const value = env.TEST_DATABASE_URL?.trim();
  if (!value) {
    throw new Error('TEST_DATABASE_URL is required for disposable integration tests');
  }

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new Error('TEST_DATABASE_URL must be a valid PostgreSQL URL');
  }

  if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') {
    throw new Error('TEST_DATABASE_URL must be a valid PostgreSQL URL');
  }

  const databaseName = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
  const clearlyTestOnly = /(^|[_-])test([_-]|$)/i.test(databaseName);
  if (!clearlyTestOnly) {
    throw new Error(
      `Refusing database "${databaseName || '(missing name)'}". Disposable integration databases must contain a standalone "test" marker.`,
    );
  }

  return value;
}
