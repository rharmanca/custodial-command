import bcrypt from 'bcrypt';

import {
  requireE2EAdminCredentials,
  requireTestDatabaseUrl,
} from './testEnvironment.js';

const databaseUrl = requireTestDatabaseUrl();
const { username, password } = requireE2EAdminCredentials();

process.env.DATABASE_URL = databaseUrl;
process.env.NODE_ENV = 'test';
process.env.PORT = process.env.TEST_PORT?.trim() || '5000';
process.env.ADMIN_USERNAME = username;
process.env.ADMIN_PASSWORD_HASH = await bcrypt.hash(password, 10);
process.env.SESSION_SECRET = 'custodial-command-local-e2e-session-secret-not-for-production';

// A disposable test server must never inherit production notification or cache services.
process.env.RESEND_API_KEY = '';
process.env.ALERT_RECIPIENT = 'e2e-notifications@example.invalid';
process.env.REDIS_URL = '';
process.env.RATE_LIMIT_GENERAL_MAX = '100000';
process.env.RATE_LIMIT_MAX_REQUESTS = '100000';
process.env.RATE_LIMIT_STRICT_MAX = '100000';
process.env.RATE_LIMIT_WRITE_MAX = '100000';
process.env.RATE_LIMIT_READ_MAX = '100000';
delete process.env.RAILWAY_ENVIRONMENT;
delete process.env.RAILWAY_SERVICE_ID;
delete process.env.REPL_SLUG;

await import('../server/index.ts');
