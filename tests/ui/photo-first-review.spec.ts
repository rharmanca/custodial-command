import { test, expect, type Page } from '@playwright/test';
import { readFile } from 'node:fs/promises';

test.use({ serviceWorkers: 'block' });

function viewportForRun(projectName: string): { width: number; height: number } | undefined {
  const requestedViewport = process.env.PHOTO_REVIEW_VIEWPORT;

  if (requestedViewport === 'mobile' || (!requestedViewport && projectName === 'chromium-mobile')) {
    return { width: 375, height: 812 };
  }

  if (requestedViewport === 'tablet') {
    return { width: 768, height: 1024 };
  }

  if (requestedViewport === 'desktop') {
    return { width: 1280, height: 720 };
  }

  return undefined;
}

test.beforeEach(async ({ page }, testInfo) => {
  const viewport = viewportForRun(testInfo.project.name);
  if (viewport) {
    await page.setViewportSize(viewport);
  }
});

const PHOTO_FIXTURE_URL = '/icon-192x192.svg';
const PENDING_INSPECTION = {
  id: 130013,
  inspectorName: 'Task 13 fixture',
  school: 'main-campus',
  date: '2026-07-18',
  inspectionType: 'single_room',
  locationDescription: 'North Hallway',
  roomNumber: 'N-101',
  locationCategory: 'Hallway',
  buildingName: null,
  buildingInspectionId: null,
  floors: null,
  verticalHorizontalSurfaces: null,
  ceiling: null,
  restrooms: null,
  customerSatisfaction: null,
  trash: null,
  projectCleaning: null,
  activitySupport: null,
  safetyCompliance: null,
  equipment: null,
  monitoring: null,
  notes: null,
  images: [PHOTO_FIXTURE_URL, PHOTO_FIXTURE_URL],
  verifiedRooms: null,
  isCompleted: false,
  createdAt: '2026-07-18T12:00:00.000Z',
  status: 'pending_review',
  captureTimestamp: '2026-07-18T12:00:00.000Z',
  completionTimestamp: null,
  quickNotes: 'Check the north hallway floors.',
  captureLocation: 'north-hallway',
  tags: [],
  scheduleId: null,
};

const RATING_CATEGORIES = [
  'Floors',
  'Vertical and Horizontal Surfaces',
  'Ceiling',
  'Restrooms',
  'Customer Satisfaction and Coordination',
  'Trash',
  'Project Cleaning',
  'Activity Support',
  'Safety and Compliance',
  'Equipment',
  'Monitoring',
] as const;

interface ReviewRouteState {
  pending: typeof PENDING_INSPECTION[];
  pendingGetRequests: number;
  completeRequests: number;
  discardRequests: number;
  completeMethods: string[];
  discardMethods: string[];
  completionPayloads: unknown[];
}

function createReviewRouteState(): ReviewRouteState {
  return {
    pending: [{ ...PENDING_INSPECTION, images: [...PENDING_INSPECTION.images] }],
    pendingGetRequests: 0,
    completeRequests: 0,
    discardRequests: 0,
    completeMethods: [],
    discardMethods: [],
    completionPayloads: [],
  };
}

async function mockReviewRoutes(
  page: Page,
  state: ReviewRouteState,
  options: { completionFailures?: number } = {},
): Promise<void> {
  let completionFailuresRemaining = options.completionFailures ?? 0;

  await page.addInitScript(() => {
    window.sessionStorage.setItem('adminToken', 'local-review-admin-token');
  });

  await page.route('**/api/csrf-token', async route => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ csrfToken: 'local-review-test-token', expiresIn: 3_600_000 }),
    });
  });

  await page.route('**/api/inspections/pending*', async route => {
    expect(route.request().headers().authorization).toBe('Bearer local-review-admin-token');
    state.pendingGetRequests += 1;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        success: true,
        data: state.pending,
        pagination: {
          currentPage: 1,
          totalPages: 1,
          totalCount: state.pending.length,
          limit: 100,
        },
        filters: {},
      }),
    });
  });

  await page.route('**/api/inspections/130013/complete', async route => {
    expect(route.request().headers().authorization).toBe('Bearer local-review-admin-token');
    state.completeRequests += 1;
    state.completeMethods.push(route.request().method());
    state.completionPayloads.push(route.request().postDataJSON());

    if (completionFailuresRemaining > 0) {
      completionFailuresRemaining -= 1;
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ message: 'Completion failed for test' }),
      });
      return;
    }

    state.pending = [];
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, message: 'Inspection completed' }),
    });
  });

  await page.route('**/api/inspections/130013/discard', async route => {
    expect(route.request().headers().authorization).toBe('Bearer local-review-admin-token');
    state.discardRequests += 1;
    state.discardMethods.push(route.request().method());
    state.pending = [];
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ success: true, message: 'Inspection discarded' }),
    });
  });
}

async function openReview(page: Page): Promise<void> {
  await page.goto('/photo-review?source=dashboard');
  await expect(page.getByRole('heading', { name: 'Photo-First Review', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Review', exact: true }).click();
  await expect(page).toHaveURL(/\/photo-review\?source=dashboard&id=130013$/);
  await expect(page.getByRole('heading', { name: 'Review Inspection' })).toBeVisible();
}

async function rateAllCategories(page: Page): Promise<void> {
  for (const category of RATING_CATEGORIES) {
    const rating = page.getByRole('button', { name: `${category}: 5 stars`, exact: true });
    await expect(rating).toBeVisible();
    await rating.click();
    await expect(rating).toHaveAttribute('aria-pressed', 'true');
  }
}

test.describe('Photo-First Review', () => {
  test('requires administrator login before loading the pending queue', async ({ page }) => {
    let pendingRequests = 0;
    await page.route('**/api/inspections/pending*', async route => {
      pendingRequests += 1;
      await route.abort();
    });

    await page.goto('/photo-review?source=dashboard');

    await expect(page.getByRole('heading', { name: 'Administrator Login' })).toBeVisible();
    await expect(page.getByLabel('Username')).toBeVisible();
    await expect(page.getByLabel('Password')).toBeVisible();
    expect(pendingRequests).toBe(0);
  });

  test('opens the pending queue and keeps selection/back navigation usable on mobile', async ({ page }, testInfo) => {
    const state = createReviewRouteState();
    await mockReviewRoutes(page, state);
    await page.goto('/photo-review?source=dashboard');

    const expectedViewport = viewportForRun(testInfo.project.name);
    if (expectedViewport) {
      expect(page.viewportSize()).toEqual(expectedViewport);
    }
    await expect(page).toHaveURL(/\/photo-review\?source=dashboard$/);
    const main = page.getByRole('main');
    await expect(main).toContainText(/Desktop Only|Photo-First Review/);
    expect(await main.innerText()).not.toContain('Desktop Only');
    await expect(page.getByRole('heading', { name: 'Photo-First Review', exact: true })).toBeVisible();

    if (expectedViewport?.width === 375) {
      const locationBox = await page.getByText('North Hallway', { exact: true }).boundingBox();
      const reviewBox = await page.getByRole('button', { name: 'Review', exact: true }).boundingBox();
      const discardBox = await page.getByRole('button', { name: 'Discard', exact: true }).boundingBox();
      expect(locationBox).not.toBeNull();
      expect(reviewBox).not.toBeNull();
      expect(discardBox).not.toBeNull();
      if (locationBox && reviewBox && discardBox) {
        const metadataBottom = locationBox.y + locationBox.height;
        expect(reviewBox.y).toBeGreaterThanOrEqual(metadataBottom);
        expect(discardBox.y).toBeGreaterThanOrEqual(metadataBottom);
      }
    }

    await page.getByRole('button', { name: 'Review', exact: true }).click();

    await expect(page).toHaveURL(/\/photo-review\?source=dashboard&id=130013$/);
    await expect(page.getByRole('heading', { name: 'Review Inspection' })).toBeVisible();
    await expect(page.getByText('Photos (2)')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Complete Inspection' })).toBeVisible();

    await page.getByRole('button', { name: 'Back to Pending List' }).click();

    await expect(page).toHaveURL(/\/photo-review\?source=dashboard$/);
    await expect(page.getByRole('heading', { name: 'Photo-First Review', exact: true })).toBeVisible();
  });

  test('updates the selected photo when the second thumbnail is activated by keyboard', async ({ page }) => {
    const state = createReviewRouteState();
    await mockReviewRoutes(page, state);
    await openReview(page);

    const secondThumbnail = page.getByRole('button', { name: 'View photo 2', exact: true });
    await secondThumbnail.focus();
    await expect(secondThumbnail).toBeFocused();
    await secondThumbnail.press('Enter');

    await expect(secondThumbnail).toHaveAttribute('aria-pressed', 'true');
    await expect(
      page
        .getByRole('button', { name: 'Photo 2 of North Hallway', exact: true })
        .getByRole('img', { name: 'Photo 2 of North Hallway', exact: true }),
    ).toBeVisible();
  });

  test('exposes named lightbox controls and an honest broken-image fallback', async ({ page }) => {
    const state = createReviewRouteState();
    await mockReviewRoutes(page, state);
    await openReview(page);

    const lightboxTrigger = page.getByRole('button', { name: 'Photo 1 of North Hallway', exact: true });
    await lightboxTrigger.click();
    const lightbox = page.getByRole('dialog');
    await expect(lightbox).toBeVisible();
    const closeButton = page.getByRole('button', { name: 'Close photo viewer', exact: true });
    await expect(closeButton).toBeVisible();
    await expect(page.getByRole('button', { name: 'Previous photo', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Next photo', exact: true })).toBeVisible();
    const closeBox = await closeButton.boundingBox();
    expect(closeBox).not.toBeNull();
    if (closeBox) {
      expect(closeBox.x).toBeGreaterThanOrEqual(0);
      expect(closeBox.x + closeBox.width).toBeLessThanOrEqual(page.viewportSize()?.width ?? 0);
      expect(closeBox.y).toBeGreaterThanOrEqual(0);
      expect(closeBox.y + closeBox.height).toBeLessThanOrEqual(page.viewportSize()?.height ?? 0);
    }
    await closeButton.focus();
    await page.keyboard.press('Shift+Tab');
    expect(
      await lightbox.evaluate((dialog, activeElement) => dialog.contains(activeElement), await page.evaluateHandle(() => document.activeElement)),
    ).toBe(true);
    await page.keyboard.press('Escape');
    await expect(lightbox).toBeHidden();
    await expect(lightboxTrigger).toBeFocused();

    await page.route('**/icon-192x192.svg*', async route => {
      await route.fulfill({ status: 404, contentType: 'text/plain', body: 'missing' });
    });
    await page.reload();
    await expect(
      page
        .getByRole('button', { name: 'Photo 1 of North Hallway', exact: true })
        .getByRole('img', { name: 'Photo 1 of North Hallway unavailable', exact: true }),
    ).toBeVisible();
    await page.getByRole('button', { name: 'Back to Pending List' }).click();
    await expect(
      page.getByRole('img', { name: 'Inspection at North Hallway unavailable', exact: true }),
    ).toBeVisible();
  });

  test('recovers the primary photo when the thumbnail fails but the full image loads', async ({ page }) => {
    const state = createReviewRouteState();
    const fullPhoto = await readFile(new URL('../../public/icon-192x192.svg', import.meta.url));
    let releaseFullPhoto!: () => void;
    const fullPhotoGate = new Promise<void>(resolve => {
      releaseFullPhoto = resolve;
    });
    await mockReviewRoutes(page, state);
    await page.route('**/icon-192x192.svg*', async route => {
      const url = new URL(route.request().url());
      if (url.searchParams.has('thumb')) {
        await route.fulfill({ status: 404, contentType: 'text/plain', body: 'missing thumbnail' });
        return;
      }

      await fullPhotoGate;
      await route.fulfill({ status: 200, contentType: 'image/svg+xml', body: fullPhoto });
    });
    await openReview(page);

    const primaryPhoto = page.getByRole('button', { name: 'Photo 1 of North Hallway', exact: true });
    await expect(primaryPhoto.getByRole('img', { name: 'Photo 1 of North Hallway unavailable', exact: true })).toBeVisible();
    releaseFullPhoto();
    await expect(primaryPhoto.getByRole('img', { name: 'Photo 1 of North Hallway', exact: true })).toBeVisible();
  });

  test('keyboard discard opens confirmation without selecting the inspection', async ({ page }) => {
    const state = createReviewRouteState();
    await mockReviewRoutes(page, state);
    await page.goto('/photo-review?source=dashboard');

    const discardButton = page.getByRole('button', { name: 'Discard', exact: true });
    await discardButton.focus();
    await discardButton.press('Enter');

    await expect(page.getByRole('alertdialog')).toBeVisible();
    await expect(page).toHaveURL(/\/photo-review\?source=dashboard$/);
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Photo-First Review', exact: true })).toBeVisible();
  });

  test('keeps completion disabled until all eleven ratings are valid and exposes selected state', async ({ page }) => {
    const state = createReviewRouteState();
    await mockReviewRoutes(page, state);
    await openReview(page);

    await expect(page.getByRole('group', { name: 'Floors', exact: true })).toBeVisible();
    const completeButton = page.getByRole('button', { name: 'Complete Inspection', exact: true });
    await expect(completeButton).toBeDisabled();

    await rateAllCategories(page);
    await expect(completeButton).toBeEnabled();
  });

  test('shows completion failures without losing entered ratings or notes', async ({ page }) => {
    const state = createReviewRouteState();
    await mockReviewRoutes(page, state, { completionFailures: 1 });
    await openReview(page);
    await rateAllCategories(page);

    const notes = page.getByRole('textbox', { name: 'Detailed Notes' });
    await notes.fill('Keep these notes available for retry.');
    const lightingTag = page.getByRole('button', { name: /^Lighting:/ });
    await lightingTag.click();

    await page.getByRole('button', { name: 'Complete Inspection', exact: true }).click();

    await expect(page.getByRole('alert')).toContainText('Completion failed for test');
    await expect(notes).toHaveValue('Keep these notes available for retry.');
    await expect(lightingTag).toHaveAttribute('aria-pressed', 'true');
    for (const category of RATING_CATEGORIES) {
      await expect(page.getByRole('button', { name: `${category}: 5 stars`, exact: true })).toHaveAttribute('aria-pressed', 'true');
    }
    await expect(page.getByRole('button', { name: 'Complete Inspection', exact: true })).toBeEnabled();
    expect(state.completeRequests).toBe(1);
    expect(state.completeMethods).toEqual(['PATCH']);
    expect(state.completionPayloads[0]).toMatchObject({ notes: 'Keep these notes available for retry.' });
  });

  test('requires explicit discard confirmation and sends exactly one PATCH', async ({ page }) => {
    const state = createReviewRouteState();
    await mockReviewRoutes(page, state);
    await page.goto('/photo-review?source=dashboard');

    const discardButton = page.getByRole('button', { name: 'Discard', exact: true });
    await discardButton.click();
    await expect(page.getByRole('alertdialog')).toBeVisible();
    await expect(page.getByRole('alertdialog')).toContainText('Discard this inspection');

    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(page.getByRole('alertdialog')).toBeHidden();
    expect(state.discardRequests).toBe(0);
    await expect(page.getByText('North Hallway', { exact: true })).toBeVisible();

    await discardButton.click();
    await page.getByRole('button', { name: 'Confirm discard', exact: true }).click();
    await expect(page.getByText('North Hallway', { exact: true })).toBeHidden();
    expect(state.discardRequests).toBe(1);
    expect(state.discardMethods).toEqual(['PATCH']);
  });

  test('returns to the queue after PATCH success and uses the updated pending GET state', async ({ page }) => {
    const state = createReviewRouteState();
    await mockReviewRoutes(page, state);
    await openReview(page);
    await rateAllCategories(page);

    await page.getByRole('button', { name: 'Complete Inspection', exact: true }).click();

    await expect(page).toHaveURL(/\/photo-review\?source=dashboard$/);
    await expect(page.getByRole('heading', { name: 'Photo-First Review', exact: true })).toBeVisible();
    await expect(page.getByText('North Hallway', { exact: true })).toBeHidden();
    expect(state.completeRequests).toBe(1);
    expect(state.completeMethods).toEqual(['PATCH']);
    expect(state.pending).toHaveLength(0);
    expect(state.pendingGetRequests).toBeGreaterThan(1);
  });

  test('keeps the mobile submit control above the fixed bottom navigation', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    const state = createReviewRouteState();
    await mockReviewRoutes(page, state);
    await openReview(page);

    const submit = page.getByRole('button', { name: 'Complete Inspection', exact: true });
    await submit.scrollIntoViewIfNeeded();
    const submitBox = await submit.boundingBox();
    expect(submitBox).not.toBeNull();

    const mobileNavigation = page.getByRole('navigation', { name: 'Main navigation' });
    await expect(mobileNavigation).toBeVisible();
    const navigationBox = await mobileNavigation.boundingBox();
    expect(navigationBox).not.toBeNull();
    if (navigationBox && submitBox) {
      expect(submitBox.y + submitBox.height).toBeLessThanOrEqual(navigationBox.y);
    }
  });
});
