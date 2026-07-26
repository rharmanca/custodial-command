export type SchoolOption = Readonly<{
  value: string;
  label: string;
}>;

export type InstanceConfig = Readonly<{
  appName: string;
  organizationName: string;
  appHeader: string;
  schoolLabel: string;
  schools: readonly SchoolOption[];
  featuredSchools: readonly string[];
}>;

type InstanceConfigEnv = Readonly<
  Partial<{
    VITE_APP_NAME: string;
    VITE_ORGANIZATION_NAME: string;
    VITE_APP_HEADER: string;
    VITE_SCHOOL_LABEL: string;
    VITE_SCHOOLS_JSON: string;
    VITE_FEATURED_SCHOOLS: string;
  }>
>;

const DEFAULT_APP_NAME = 'Custodial Command';
const DEFAULT_SCHOOL_LABEL = 'School';
const DEFAULT_SCHOOLS = freezeSchoolOptions([
  { value: 'main-campus', label: 'Main Campus' },
]);

function trimOrUndefined(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed === undefined || trimmed.length === 0 ? undefined : trimmed;
}

function trimOrEmpty(value: string | undefined): string {
  return value?.trim() ?? '';
}

function createConfigError(setting: string, reason: string): Error {
  return new Error(`${setting} ${reason}`);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function freezeSchoolOptions(options: SchoolOption[]): readonly SchoolOption[] {
  return Object.freeze(options.map(option => Object.freeze({ ...option })));
}

function parseSchoolsJson(rawSchoolsJson: string | undefined): readonly SchoolOption[] {
  if (rawSchoolsJson === undefined) {
    return DEFAULT_SCHOOLS;
  }

  const trimmed = rawSchoolsJson.trim();
  if (trimmed.length === 0) {
    throw createConfigError('VITE_SCHOOLS_JSON', 'must not be blank when provided');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw createConfigError(
      'VITE_SCHOOLS_JSON',
      'must be valid JSON for an array of school options',
    );
  }

  if (!Array.isArray(parsed)) {
    throw createConfigError('VITE_SCHOOLS_JSON', 'must be a JSON array of school objects');
  }

  const seenValues = new Set<string>();
  const schools: SchoolOption[] = [];

  for (const entry of parsed) {
    if (!isPlainObject(entry)) {
      throw createConfigError('VITE_SCHOOLS_JSON', 'must contain only school objects');
    }

    const value = trimOrUndefined(typeof entry.value === 'string' ? entry.value : undefined);
    const label = trimOrUndefined(typeof entry.label === 'string' ? entry.label : undefined);

    if (value === undefined) {
      throw createConfigError('VITE_SCHOOLS_JSON', 'must not include blank school values');
    }

    if (label === undefined) {
      throw createConfigError('VITE_SCHOOLS_JSON', 'must not include blank school labels');
    }

    if (seenValues.has(value)) {
      throw createConfigError('VITE_SCHOOLS_JSON', 'must not contain duplicate school values');
    }

    seenValues.add(value);
    schools.push({ value, label });
  }

  return freezeSchoolOptions(schools);
}

function parseFeaturedSchools(
  rawFeaturedSchools: string | undefined,
  validSchoolValues: readonly string[],
): readonly string[] {
  const trimmed = trimOrUndefined(rawFeaturedSchools);

  if (trimmed === undefined) {
    return Object.freeze([] as string[]);
  }

  const validValues = new Set(validSchoolValues);
  const featuredSchools: string[] = [];
  const seenValues = new Set<string>();

  for (const candidate of trimmed.split(',')) {
    const value = candidate.trim();
    if (value.length === 0 || seenValues.has(value)) {
      continue;
    }

    if (!validValues.has(value)) {
      throw createConfigError(
        'VITE_FEATURED_SCHOOLS',
        'must only include values from the configured school list',
      );
    }

    seenValues.add(value);
    featuredSchools.push(value);
  }

  return Object.freeze(featuredSchools);
}

export function createInstanceConfig(env: InstanceConfigEnv): InstanceConfig {
  const appName = trimOrUndefined(env.VITE_APP_NAME) ?? DEFAULT_APP_NAME;
  const organizationName = trimOrEmpty(env.VITE_ORGANIZATION_NAME);
  const appHeader = trimOrUndefined(env.VITE_APP_HEADER) ?? appName;
  const schoolLabel = trimOrUndefined(env.VITE_SCHOOL_LABEL) ?? DEFAULT_SCHOOL_LABEL;
  const schools = parseSchoolsJson(env.VITE_SCHOOLS_JSON);
  const featuredSchools = parseFeaturedSchools(
    env.VITE_FEATURED_SCHOOLS,
    schools.map(school => school.value),
  );

  return Object.freeze({
    appName,
    organizationName,
    appHeader,
    schoolLabel,
    schools,
    featuredSchools,
  });
}

export const instanceConfig = createInstanceConfig((import.meta.env ?? {}) as InstanceConfigEnv);

export function getSchoolDisplayLabel(
  value: string,
  schools: readonly SchoolOption[] = instanceConfig.schools,
): string {
  return schools.find(school => school.value === value)?.label ?? value;
}
