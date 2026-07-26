export const APP_ROUTES = {
  Custodial: '/',
  'Quick Capture': '/quick-capture',
  'Custodial Notes': '/custodial-notes',
  'Custodial Inspection': '/custodial-inspection',
  'Whole Building Inspection': '/whole-building-inspection',
  'Photo Review': '/photo-review',
  'Inspection Data': '/inspection-data',
  'Rating Criteria': '/rating-criteria',
  'Scores Dashboard': '/scores-dashboard',
  'Analytics Dashboard': '/analytics-dashboard',
  'Monthly Feedback': '/monthly-feedback',
  'Schedule Reports': '/schedule-reports',
  'Schedule Management': '/schedule-management',
  'admin-inspections': '/admin-inspections',
} as const;

export type AppPage = keyof typeof APP_ROUTES;
export type RenderedPage = AppPage | 'Not Found';
export type NavigationParams = Record<string, string | number | null | undefined>;

const PATH_TO_PAGE = Object.fromEntries(
  Object.entries(APP_ROUTES).map(([page, path]) => [path, page]),
) as Record<string, AppPage>;

export function pathForPage(page: AppPage): string {
  return APP_ROUTES[page];
}

export function pageFromPath(location: string): RenderedPage {
  const pathname = location.split(/[?#]/, 1)[0].replace(/\/$/, '') || '/';
  return PATH_TO_PAGE[pathname] ?? 'Not Found';
}

export function buildAppPath(
  page: AppPage,
  params: NavigationParams = {},
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== null && value !== undefined && value !== '') {
      search.set(key, String(value));
    }
  }
  const query = search.toString();
  return query ? `${pathForPage(page)}?${query}` : pathForPage(page);
}
