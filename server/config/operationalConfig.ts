export type ServerOperationalConfig = Readonly<{
  publicAppOrigin: string;
  allowedOrigins: readonly string[];
  notifications: Readonly<{
    enabled: boolean;
    recipient: string | null;
    from: string | null;
    reviewUrl: string;
  }>;
}>;

type ServerOperationalConfigEnv = Readonly<
  {
    [key: string]: string | undefined;
    NODE_ENV?: string;
    PUBLIC_APP_ORIGIN?: string;
    ALLOWED_ORIGINS?: string;
    RAILWAY_PUBLIC_DOMAIN?: string;
    RESEND_API_KEY?: string;
    ALERT_RECIPIENT?: string;
    NOTIFICATION_FROM?: string;
  }
>;

const LOCAL_APP_ORIGIN = 'http://localhost:5000';
const LOCAL_CLIENT_ORIGIN = 'http://localhost:5173';

function optionalTrimmed(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function parseHttpOrigin(value: string, fieldName: string): string {
  try {
    const parsed = new URL(value);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      throw new Error('unsupported protocol');
    }
    if (parsed.username || parsed.password) {
      throw new Error('credentials are not allowed');
    }
    return parsed.origin;
  } catch {
    throw new Error(`${fieldName} must contain valid HTTP(S) origins`);
  }
}

function resolvePublicAppOrigin(env: ServerOperationalConfigEnv): string {
  const configuredOrigin = optionalTrimmed(env.PUBLIC_APP_ORIGIN);
  if (configuredOrigin) {
    return parseHttpOrigin(configuredOrigin, 'Public application origin');
  }

  const railwayDomain = optionalTrimmed(env.RAILWAY_PUBLIC_DOMAIN);
  if (railwayDomain) {
    return parseHttpOrigin(
      `https://${railwayDomain}`,
      'Railway public domain',
    );
  }

  if (env.NODE_ENV === 'production') {
    throw new Error('Public application origin is required in production');
  }

  return LOCAL_APP_ORIGIN;
}

function resolveAllowedOrigins(
  env: ServerOperationalConfigEnv,
  publicAppOrigin: string,
): readonly string[] {
  const origins = env.NODE_ENV === 'production'
    ? [publicAppOrigin]
    : [LOCAL_APP_ORIGIN, LOCAL_CLIENT_ORIGIN, publicAppOrigin];

  const configuredOrigins = env.ALLOWED_ORIGINS?.split(',') ?? [];
  for (const configuredOrigin of configuredOrigins) {
    const value = optionalTrimmed(configuredOrigin);
    if (value) {
      origins.push(parseHttpOrigin(value, 'Allowed origins'));
    }
  }

  return Object.freeze(Array.from(new Set(origins)));
}

export function createServerOperationalConfig(
  env: ServerOperationalConfigEnv,
): ServerOperationalConfig {
  const publicAppOrigin = resolvePublicAppOrigin(env);
  const allowedOrigins = resolveAllowedOrigins(env, publicAppOrigin);
  const notificationsEnabled = Boolean(optionalTrimmed(env.RESEND_API_KEY));
  const recipient = optionalTrimmed(env.ALERT_RECIPIENT) ?? null;
  const from = optionalTrimmed(env.NOTIFICATION_FROM) ?? null;

  if (notificationsEnabled && (!recipient || !from)) {
    throw new Error(
      'Notification sender and recipient are required when notifications are enabled',
    );
  }

  const notifications = Object.freeze({
    enabled: notificationsEnabled,
    recipient,
    from,
    reviewUrl: `${publicAppOrigin}/review`,
  });

  return Object.freeze({
    publicAppOrigin,
    allowedOrigins,
    notifications,
  });
}

export const serverOperationalConfig = createServerOperationalConfig(process.env);
