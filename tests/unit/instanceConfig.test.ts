import { describe, expect, it, vi } from 'vitest';

import { createInstanceConfig, getSchoolDisplayLabel } from '@/config/instanceConfig';

function expectDeepFrozenConfig(
  config: ReturnType<typeof createInstanceConfig>,
  expectedFirstSchoolLabel: string,
) {
  expect(Object.isFrozen(config)).toBe(true);
  expect(Object.isFrozen(config.schools)).toBe(true);
  expect(Object.isFrozen(config.featuredSchools)).toBe(true);
  expect(config.schools).toHaveLength(1);
  expect(Object.isFrozen(config.schools[0])).toBe(true);

  const originalAppName = config.appName;
  const originalSchoolLabel = config.schools[0].label;
  const originalSchoolsLength = config.schools.length;
  const originalFeaturedSchoolsLength = config.featuredSchools.length;

  try {
    (config as { appName: string }).appName = 'Mutated App Name';
  } catch {
    // Frozen objects may throw in strict mode.
  }

  try {
    (config.schools as Array<{ value: string; label: string }>).push({
      value: 'mutated-campus',
      label: 'Mutated Campus',
    });
  } catch {
    // Frozen arrays may throw in strict mode.
  }

  try {
    (config.schools[0] as { value: string; label: string }).label = 'Mutated Campus';
  } catch {
    // Frozen nested objects may throw in strict mode.
  }

  try {
    (config.featuredSchools as string[]).push('mutated-campus');
  } catch {
    // Frozen arrays may throw in strict mode.
  }

  expect(config.appName).toBe(originalAppName);
  expect(config.schools).toHaveLength(originalSchoolsLength);
  expect(config.schools[0].label).toBe(originalSchoolLabel);
  expect(config.schools[0].label).toBe(expectedFirstSchoolLabel);
  expect(config.featuredSchools).toHaveLength(originalFeaturedSchoolsLength);
}

describe('instanceConfig', () => {
  it('uses neutral defaults when the public env is empty', () => {
    const config = createInstanceConfig({});

    expect(config).toEqual({
      appName: 'Custodial Command',
      organizationName: '',
      appHeader: 'Custodial Command',
      schoolLabel: 'School',
      schools: [{ value: 'main-campus', label: 'Main Campus' }],
      featuredSchools: [],
    });
  });

  it('keeps neutral defaults deeply frozen at runtime', () => {
    const config = createInstanceConfig({});

    expectDeepFrozenConfig(config, 'Main Campus');
  });

  it('keeps configured results deeply frozen at runtime', () => {
    const config = createInstanceConfig({
      VITE_APP_NAME: '  Northwind Command  ',
      VITE_ORGANIZATION_NAME: '  Northwind Group  ',
      VITE_APP_HEADER: '  Northwind Dashboard  ',
      VITE_SCHOOL_LABEL: '  Site  ',
      VITE_SCHOOLS_JSON:
        '  [ { "value": "  north-campus  ", "label": "  North Campus  " }, { "value": "south-campus", "label": " South Campus " } ]  ',
      VITE_FEATURED_SCHOOLS: '  south-campus, north-campus  ',
    });

    expect(Object.isFrozen(config)).toBe(true);
    expect(Object.isFrozen(config.schools)).toBe(true);
    expect(Object.isFrozen(config.featuredSchools)).toBe(true);
    expect(config.schools).toHaveLength(2);
    expect(Object.isFrozen(config.schools[0])).toBe(true);
    expect(Object.isFrozen(config.schools[1])).toBe(true);

    const originalAppName = config.appName;
    const originalSchoolLabels = config.schools.map(school => school.label);
    const originalSchoolsLength = config.schools.length;
    const originalFeaturedSchoolsLength = config.featuredSchools.length;

    try {
      (config as { appName: string }).appName = 'Mutated App Name';
    } catch {
      // Frozen objects may throw in strict mode.
    }

    try {
      (config.schools as Array<{ value: string; label: string }>).push({
        value: 'mutated-campus',
        label: 'Mutated Campus',
      });
    } catch {
      // Frozen arrays may throw in strict mode.
    }

    try {
      (config.schools[0] as { value: string; label: string }).label = 'Mutated Campus';
    } catch {
      // Frozen nested objects may throw in strict mode.
    }

    try {
      (config.featuredSchools as string[]).push('mutated-campus');
    } catch {
      // Frozen arrays may throw in strict mode.
    }

    expect(config.appName).toBe(originalAppName);
    expect(config.schools).toHaveLength(originalSchoolsLength);
    expect(config.schools.map(school => school.label)).toEqual(originalSchoolLabels);
    expect(config.featuredSchools).toHaveLength(originalFeaturedSchoolsLength);
  });

  it('keeps the explicit env builder pure and requires an env argument', () => {
    expect(createInstanceConfig.length).toBe(1);
    expect(() => createInstanceConfig(undefined as never)).toThrow(TypeError);
  });

  it('trims branding fields, school options, and featured school entries', () => {
    const config = createInstanceConfig({
      VITE_APP_NAME: '  Northwind Command  ',
      VITE_ORGANIZATION_NAME: '  Northwind Group  ',
      VITE_APP_HEADER: '  Northwind Dashboard  ',
      VITE_SCHOOL_LABEL: '  Site  ',
      VITE_SCHOOLS_JSON:
        '  [ { "value": "  north-campus  ", "label": "  North Campus  " }, { "value": "south-campus", "label": " South Campus " } ]  ',
      VITE_FEATURED_SCHOOLS: '  south-campus, north-campus  ',
    });

    expect(config).toEqual({
      appName: 'Northwind Command',
      organizationName: 'Northwind Group',
      appHeader: 'Northwind Dashboard',
      schoolLabel: 'Site',
      schools: [
        { value: 'north-campus', label: 'North Campus' },
        { value: 'south-campus', label: 'South Campus' },
      ],
      featuredSchools: ['south-campus', 'north-campus'],
    });
  });

  it('deduplicates featured schools while preserving first-seen order', () => {
    const config = createInstanceConfig({
      VITE_SCHOOLS_JSON:
        '[{"value":"alpha-campus","label":"Alpha Campus"},{"value":"beta-campus","label":"Beta Campus"}]',
      VITE_FEATURED_SCHOOLS: ' beta-campus, alpha-campus, beta-campus, alpha-campus ',
    });

    expect(config.featuredSchools).toEqual(['beta-campus', 'alpha-campus']);
  });

  it('resolves configured school values to labels and preserves unknown historical values', () => {
    const schools = [
      { value: 'main-campus', label: 'Main Campus' },
      { value: 'north-campus', label: 'North Campus' },
    ] as const;

    expect(getSchoolDisplayLabel('main-campus', schools)).toBe('Main Campus');
    expect(getSchoolDisplayLabel('Legacy Building', schools)).toBe('Legacy Building');
  });

  it('exports the browser instance config from import.meta.env', async () => {
    vi.resetModules();
    vi.stubEnv('VITE_APP_NAME', '  Riverstone Command  ');
    vi.stubEnv('VITE_ORGANIZATION_NAME', '  Riverstone Co  ');
    vi.stubEnv('VITE_APP_HEADER', '  Riverstone Board  ');
    vi.stubEnv('VITE_SCHOOL_LABEL', '  Campus  ');
    vi.stubEnv(
      'VITE_SCHOOLS_JSON',
      '[{"value":"river-campus","label":"River Campus"}]',
    );
    vi.stubEnv('VITE_FEATURED_SCHOOLS', ' river-campus ');

    try {
      const { instanceConfig } = await import('@/config/instanceConfig');

      expect(instanceConfig).toEqual({
        appName: 'Riverstone Command',
        organizationName: 'Riverstone Co',
        appHeader: 'Riverstone Board',
        schoolLabel: 'Campus',
        schools: [{ value: 'river-campus', label: 'River Campus' }],
        featuredSchools: ['river-campus'],
      });
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });

  it.each([
    ['malformed school JSON', '{'],
    ['non-array school JSON', '{"value":"alpha-campus"}'],
    ['blank school value', '[{"value":"   ","label":"Alpha Campus"}]'],
    ['blank school label', '[{"value":"alpha-campus","label":"   "}]'],
    ['duplicate school values', '[{"value":"alpha-campus","label":"Alpha Campus"},{"value":" alpha-campus ","label":"Duplicate Campus"}]'],
    ['non-object school entry', '[null]'],
  ] as const)('rejects %s', (_label, schoolsJson) => {
    expect(() =>
      createInstanceConfig({
        VITE_SCHOOLS_JSON: schoolsJson,
      }),
    ).toThrowError(/VITE_SCHOOLS_JSON/);
  });

  it('rejects featured schools that are missing from the configured school list', () => {
    expect(() =>
      createInstanceConfig({
        VITE_SCHOOLS_JSON:
          '[{"value":"alpha-campus","label":"Alpha Campus"},{"value":"beta-campus","label":"Beta Campus"}]',
        VITE_FEATURED_SCHOOLS: 'gamma-campus',
      }),
    ).toThrowError(/VITE_FEATURED_SCHOOLS/);
  });

  it('does not silently fall back when explicit school JSON is blank', () => {
    expect(() =>
      createInstanceConfig({
        VITE_SCHOOLS_JSON: '   ',
      }),
    ).toThrowError(/VITE_SCHOOLS_JSON/);
  });
});
