import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

function readSource(relativePath: string): string {
  return readFileSync(resolve(repoRoot, relativePath), 'utf8');
}

describe('frontend config source contracts', () => {
  it('binds branding and report surfaces to instanceConfig instead of hard-coded organization strings', () => {
    const appHeaderSource = readSource('src/components/layout/AppHeader.tsx');
    expect(appHeaderSource).toContain('instanceConfig.appHeader');

    const appSource = readSource('src/App.tsx');
    expect(appSource).toContain('instanceConfig.appName');
    expect(appSource).toContain('`${instanceConfig.appName} Installed Successfully!`');
    expect(appSource).toContain('{instanceConfig.appName} Successfully Installed!');

    const appFooterSource = readSource('src/components/layout/AppFooter.tsx');
    expect(appFooterSource).toContain('instanceConfig.appName');

    const reportHelpersSource = readSource('src/utils/reportHelpers.ts');
    expect(reportHelpersSource).toContain('instanceConfig.appName');

    const printReportGeneratorSource = readSource('src/utils/printReportGenerator.ts');
    expect(printReportGeneratorSource).toContain('instanceConfig.appName');
    expect(printReportGeneratorSource).toContain(
      '`${instanceConfig.appName} Category Analysis Report`',
    );
    expect(printReportGeneratorSource).toContain(
      '`${instanceConfig.appName} Custom Report`',
    );
    expect(printReportGeneratorSource).toContain(
      '`${instanceConfig.appName} Building Walkthrough Inspection Report`',
    );
  });

  it('routes every duplicated school surface through instanceConfig.schools projections', () => {
    const schoolSurfaceFiles = [
      'src/components/MonthlyFeedbackUploadForm.tsx',
      'src/components/review/PendingInspectionList.tsx',
      'src/components/schedules/ScheduleForm.tsx',
      'src/hooks/use-building-inspection-form.tsx',
      'src/pages/admin-inspections.tsx',
      'src/pages/custodial-inspection.tsx',
      'src/pages/custodial-notes.tsx',
      'src/pages/monthly-feedback.tsx',
      'src/pages/quick-capture.tsx',
      'src/pages/whole-building-inspection.tsx',
    ] as const;

    for (const relativePath of schoolSurfaceFiles) {
      const source = readSource(relativePath);
      expect(source, relativePath).toContain('instanceConfig.schools');
    }

    expect(readSource('src/pages/monthly-feedback.tsx')).toContain('school.label');
    expect(readSource('src/pages/custodial-notes.tsx')).toContain('school.label');
  });

  it('derives school-specific issue presets from featured schools and removes the hard-coded school codes', () => {
    const filterPresetsSource = readSource('src/components/filters/FilterPresets.tsx');
    expect(filterPresetsSource).toContain('instanceConfig.featuredSchools');
    expect(filterPresetsSource).toContain('buildFeaturedSchoolIssuePresets');
    expect(filterPresetsSource).not.toMatch(/resolveSchoolValue\s*\(/);
  });
});
