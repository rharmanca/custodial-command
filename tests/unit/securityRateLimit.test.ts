import { describe, expect, it } from 'vitest';

import { rateLimitKey } from '../../server/rateLimitKey';
import type { Request } from 'express';

function requestWithIp(ip: string | undefined, forwardedFor?: string): Request {
  return {
    headers: forwardedFor ? { 'x-forwarded-for': forwardedFor } : {},
    ip,
    socket: { remoteAddress: ip },
  } as Request;
}

describe('rate-limit client keys', () => {
  it('normalizes IPv6 clients to a shared subnet key', () => {
    const first = rateLimitKey(requestWithIp('2001:db8:abcd:1201::1'));
    const second = rateLimitKey(requestWithIp('2001:db8:abcd:12ff::2'));

    expect(first).toBe(second);
  });

  it('uses Express trust-proxy resolution instead of reparsing spoofable headers', () => {
    const request = requestWithIp('203.0.113.10', '198.51.100.25');

    expect(rateLimitKey(request)).toBe('203.0.113.10');
  });

  it('uses a stable anonymous key when no address is available', () => {
    const request = requestWithIp(undefined);

    expect(rateLimitKey(request)).toBe('anonymous');
  });
});
