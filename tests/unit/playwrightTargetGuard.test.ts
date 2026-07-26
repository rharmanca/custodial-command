import { describe, expect, it } from 'vitest';

import {
  assertPlaywrightTargetAllowed,
  getPlaywrightTestMatch,
} from '../../playwright.config';

describe('Playwright target guard', () => {
  const approvedProductionOrigin = 'https://operations.example.test';

  it.each([
    'http://127.0.0.1:5000',
    'http://localhost:5000',
    'http://[::1]:5000',
  ])('allows loopback target %s', target => {
    expect(() => assertPlaywrightTargetAllowed(target, false)).not.toThrow();
  });

  it('requires explicit opt-in for the approved production origin', () => {
    expect(() =>
      assertPlaywrightTargetAllowed(
        approvedProductionOrigin,
        false,
        approvedProductionOrigin,
      ),
    ).toThrow(/Refusing/);
    expect(() =>
      assertPlaywrightTargetAllowed(
        approvedProductionOrigin,
        true,
        approvedProductionOrigin,
      ),
    ).not.toThrow();
  });

  it.each([
    'https://example.com',
    'https://operations.example.test.example.com',
    'https://operations.example.test.evil.invalid',
  ])('rejects unapproved external target %s even with opt-in', target => {
    expect(() =>
      assertPlaywrightTargetAllowed(target, true, approvedProductionOrigin),
    ).toThrow(/Refusing/);
  });

  it('restricts the approved production target to the read-only smoke file', () => {
    expect(
      getPlaywrightTestMatch(approvedProductionOrigin, approvedProductionOrigin),
    ).toBe('**/production-smoke.spec.ts');
    expect(
      getPlaywrightTestMatch('http://127.0.0.1:5000', approvedProductionOrigin),
    ).toBe('**/*.spec.ts');
  });
});
