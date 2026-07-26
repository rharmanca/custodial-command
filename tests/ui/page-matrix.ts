import { APP_ROUTES, type AppPage } from '@/navigation/appRoutes';

export type PageAuth = 'public' | 'admin';
export type PageSeed = 'pending-inspection' | 'monthly-feedback' | 'schedule';

export interface PageCase {
  name: AppPage;
  path: string;
  heading: RegExp;
  auth: PageAuth;
  seed?: PageSeed;
}

export const PAGE_CASES: readonly PageCase[] = [
  {
    name: 'Custodial',
    path: APP_ROUTES.Custodial,
    heading: /^Capture$/,
    auth: 'public',
  },
  {
    name: 'Quick Capture',
    path: APP_ROUTES['Quick Capture'],
    heading: /^Quick Capture$/,
    auth: 'public',
  },
  {
    name: 'Custodial Notes',
    path: APP_ROUTES['Custodial Notes'],
    heading: /^Submit Custodial Note$/,
    auth: 'public',
  },
  {
    name: 'Custodial Inspection',
    path: APP_ROUTES['Custodial Inspection'],
    heading: /^Submit Inspection$/,
    auth: 'public',
  },
  {
    name: 'Whole Building Inspection',
    path: APP_ROUTES['Whole Building Inspection'],
    heading: /^Whole Building Inspection$/,
    auth: 'public',
  },
  {
    name: 'Photo Review',
    path: APP_ROUTES['Photo Review'],
    heading: /^Photo-First Review$/,
    auth: 'admin',
    seed: 'pending-inspection',
  },
  {
    name: 'Inspection Data',
    path: APP_ROUTES['Inspection Data'],
    heading: /^Enhanced Data & Reports$/,
    auth: 'public',
  },
  {
    name: 'Rating Criteria',
    path: APP_ROUTES['Rating Criteria'],
    heading: /^Rating Criteria Reference$/,
    auth: 'public',
  },
  {
    name: 'Scores Dashboard',
    path: APP_ROUTES['Scores Dashboard'],
    heading: /^Building Scores Dashboard$/,
    auth: 'public',
  },
  {
    name: 'Analytics Dashboard',
    path: APP_ROUTES['Analytics Dashboard'],
    heading: /^Analytics Dashboard$/,
    auth: 'admin',
  },
  {
    name: 'Monthly Feedback',
    path: APP_ROUTES['Monthly Feedback'],
    heading: /^Monthly Feedback Reports$/,
    auth: 'admin',
  },
  {
    name: 'Schedule Reports',
    path: APP_ROUTES['Schedule Reports'],
    heading: /^Schedule Compliance Reports$/,
    auth: 'admin',
  },
  {
    name: 'Schedule Management',
    path: APP_ROUTES['Schedule Management'],
    heading: /^Schedule Management$/,
    auth: 'admin',
  },
  {
    name: 'admin-inspections',
    path: APP_ROUTES['admin-inspections'],
    heading: /^Admin Panel$/,
    auth: 'admin',
  },
] as const;

export const NOT_FOUND_CASE = {
  path: '/not-a-real-custodial-route',
  heading: /^404 Page Not Found$/,
} as const;
