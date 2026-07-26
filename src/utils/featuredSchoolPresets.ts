import type { SchoolOption } from '@/config/instanceConfig';

export type FeaturedSchoolIssuePreset = Readonly<{
  id: string;
  schoolValue: string;
  schoolLabel: string;
  label: string;
  description: string;
}>;

export function buildFeaturedSchoolIssuePresets(
  schoolOptions: readonly SchoolOption[],
  featuredSchoolValues: readonly string[],
): readonly FeaturedSchoolIssuePreset[] {
  if (featuredSchoolValues.length === 0) {
    return Object.freeze([] as FeaturedSchoolIssuePreset[]);
  }

  const schoolByValue = new Map(schoolOptions.map(option => [option.value, option] as const));
  const presets: FeaturedSchoolIssuePreset[] = [];

  for (const featuredSchoolValue of featuredSchoolValues) {
    const schoolOption = schoolByValue.get(featuredSchoolValue);
    if (!schoolOption) {
      continue;
    }

    presets.push({
      id: `${schoolOption.value}-issues`,
      schoolValue: schoolOption.value,
      schoolLabel: schoolOption.label,
      label: `${schoolOption.label} Issues`,
      description: `Focus on ${schoolOption.label} school problems`,
    });
  }

  return Object.freeze(presets);
}
