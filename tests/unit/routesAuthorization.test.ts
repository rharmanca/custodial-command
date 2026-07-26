import { describe, expect, it } from 'vitest';

import routesSource from '../../server/routes.ts?raw';

const protectedRoutePatterns = [
  /app\.get\(\s*["']\/api\/inspections\/pending["']\s*,\s*validateAdminSession/s,
  /app\.patch\(\s*["']\/api\/inspections\/:id\/complete["']\s*,\s*validateAdminSession/s,
  /app\.patch\(\s*["']\/api\/inspections\/:id\/discard["']\s*,\s*validateAdminSession/s,
] as const;

describe('administrator route boundaries', () => {
  it.each(protectedRoutePatterns)(
    'registers the Photo Review endpoint behind validateAdminSession',
    pattern => {
      expect(routesSource).toMatch(pattern);
    },
  );

  it('hides the monthly-feedback diagnostic in production and protects it elsewhere', () => {
    expect(routesSource).toMatch(
      /if \(process\.env\.NODE_ENV === ["']production["']\)[\s\S]*?\/api\/monthly-feedback-diagnostic["'][\s\S]*?res\.status\(404\)/,
    );
    expect(routesSource).toMatch(
      /app\.get\(\s*["']\/api\/monthly-feedback-diagnostic["']\s*,\s*validateAdminSession/s,
    );
  });
});
