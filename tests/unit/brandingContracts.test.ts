import { describe, expect, it } from 'vitest';

import { createInstanceConfig } from '@/config/instanceConfig';

describe('branding contracts', () => {
  it('keeps the public instance branding neutral by default', () => {
    const config = createInstanceConfig({});

    expect(config.appName).toBe('Custodial Command');
    expect(config.appHeader).toBe('Custodial Command');
    expect(config.organizationName).toBe('');
    expect(config.schoolLabel).toBe('School');
  });
});
