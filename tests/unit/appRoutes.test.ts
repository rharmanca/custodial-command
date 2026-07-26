import { describe, expect, it } from 'vitest';
import { buildAppPath, pageFromPath, pathForPage } from '@/navigation/appRoutes';

describe('app routes', () => {
  it('round-trips every canonical page', () => {
    const pages = [
      'Custodial',
      'Quick Capture',
      'Custodial Notes',
      'Custodial Inspection',
      'Whole Building Inspection',
      'Photo Review',
      'Inspection Data',
      'Rating Criteria',
      'Scores Dashboard',
      'Analytics Dashboard',
      'Monthly Feedback',
      'Schedule Reports',
      'Schedule Management',
      'admin-inspections',
    ] as const;

    for (const page of pages) {
      expect(pageFromPath(pathForPage(page))).toBe(page);
    }
  });

  it('builds encoded query parameters', () => {
    const path = buildAppPath('Quick Capture', {
      school: 'main-campus',
      location: 'Main Hall',
      scheduleId: 12,
    });

    expect(path).toBe('/quick-capture?school=main-campus&location=Main+Hall&scheduleId=12');
    expect(pageFromPath(path)).toBe('Quick Capture');
  });

  it('returns Not Found for an unknown pathname', () => {
    expect(pageFromPath('/not-real')).toBe('Not Found');
  });
});
