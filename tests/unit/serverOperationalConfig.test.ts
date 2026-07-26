import { describe, expect, it } from 'vitest';

import { createServerOperationalConfig } from '../../server/config/operationalConfig';

describe('createServerOperationalConfig', () => {
  it('uses neutral loopback defaults outside production', () => {
    const config = createServerOperationalConfig({ NODE_ENV: 'development' });

    expect(config.publicAppOrigin).toBe('http://localhost:5000');
    expect(config.allowedOrigins).toEqual([
      'http://localhost:5000',
      'http://localhost:5173',
    ]);
    expect(config.notifications).toEqual({
      enabled: false,
      recipient: null,
      from: null,
      reviewUrl: 'http://localhost:5000/review',
    });
  });

  it('normalizes and deduplicates configured HTTP origins', () => {
    const config = createServerOperationalConfig({
      NODE_ENV: 'production',
      PUBLIC_APP_ORIGIN: ' https://operations.example.test/path ',
      ALLOWED_ORIGINS:
        'https://portal.example.test, https://operations.example.test,https://portal.example.test/',
    });

    expect(config.publicAppOrigin).toBe('https://operations.example.test');
    expect(config.allowedOrigins).toEqual([
      'https://operations.example.test',
      'https://portal.example.test',
    ]);
    expect(config.notifications.reviewUrl).toBe(
      'https://operations.example.test/review',
    );
  });

  it('derives the public origin from a Railway public domain', () => {
    const config = createServerOperationalConfig({
      NODE_ENV: 'production',
      RAILWAY_PUBLIC_DOMAIN: 'operations.example.test',
    });

    expect(config.publicAppOrigin).toBe('https://operations.example.test');
    expect(config.allowedOrigins).toEqual(['https://operations.example.test']);
  });

  it('requires an explicit public origin in production', () => {
    expect(() =>
      createServerOperationalConfig({ NODE_ENV: 'production' }),
    ).toThrow('Public application origin is required in production');
  });

  it.each([
    ['PUBLIC_APP_ORIGIN', 'ftp://invalid.example.test'],
    ['ALLOWED_ORIGINS', 'not a url'],
  ])('rejects invalid %s without echoing its raw value', (field, rawValue) => {
    let caught: unknown;

    try {
      createServerOperationalConfig({
        NODE_ENV: 'development',
        [field]: rawValue,
      });
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(Error);
    expect((caught as Error).message).not.toContain(rawValue);
  });

  it('requires sender and recipient when notifications are enabled', () => {
    expect(() =>
      createServerOperationalConfig({
        NODE_ENV: 'development',
        RESEND_API_KEY: 'configured-for-test',
      }),
    ).toThrow('Notification sender and recipient are required when notifications are enabled');
  });

  it('returns configured notification delivery settings without exposing the API key', () => {
    const config = createServerOperationalConfig({
      NODE_ENV: 'production',
      PUBLIC_APP_ORIGIN: 'https://operations.example.test',
      RESEND_API_KEY: 'configured-for-test',
      ALERT_RECIPIENT: 'alerts@example.test',
      NOTIFICATION_FROM: 'Custodial Command <notifications@example.test>',
    });

    expect(config.notifications).toEqual({
      enabled: true,
      recipient: 'alerts@example.test',
      from: 'Custodial Command <notifications@example.test>',
      reviewUrl: 'https://operations.example.test/review',
    });
    expect(config).not.toHaveProperty('resendApiKey');
    expect(config.notifications).not.toHaveProperty('apiKey');
  });
});
