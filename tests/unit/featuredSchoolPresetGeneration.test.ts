import { describe, expect, it } from 'vitest';

import { buildFeaturedSchoolIssuePresets } from '@/utils/featuredSchoolPresets';

const schoolOptions = [
  { value: 'alpha-campus', label: 'Alpha Campus' },
  { value: 'beta-campus', label: 'Beta Campus' },
  { value: 'gamma-campus', label: 'Gamma Campus' },
] as const;

describe('buildFeaturedSchoolIssuePresets', () => {
  it('preserves configured order and resolves labels from the configured school options', () => {
    const presets = buildFeaturedSchoolIssuePresets(schoolOptions, ['gamma-campus', 'beta-campus']);

    expect(presets).toEqual([
      {
        id: 'gamma-campus-issues',
        schoolValue: 'gamma-campus',
        schoolLabel: 'Gamma Campus',
        label: 'Gamma Campus Issues',
        description: 'Focus on Gamma Campus school problems',
      },
      {
        id: 'beta-campus-issues',
        schoolValue: 'beta-campus',
        schoolLabel: 'Beta Campus',
        label: 'Beta Campus Issues',
        description: 'Focus on Beta Campus school problems',
      },
    ]);
  });

  it('returns no school-specific presets when the featured list is empty', () => {
    expect(buildFeaturedSchoolIssuePresets(schoolOptions, [])).toEqual([]);
  });
});
