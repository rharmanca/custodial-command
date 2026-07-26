import {
  createQuickCapture,
  deleteInspection,
  getInspection,
  loginAsAdmin,
} from './fixtures/api';
import { expect, test } from './fixtures/auth';

test.describe('deterministic API fixtures', () => {
  test.describe.configure({ mode: 'serial' });

  test('creates, fetches, and removes a uniquely marked pending inspection', async ({ request }, testInfo) => {
    const sessionToken = await loginAsAdmin(request);
    const created = await createQuickCapture(request, {
      workerIndex: testInfo.workerIndex,
    });

    try {
      const fetched = await getInspection(request, created.id);
      expect(fetched.id).toBe(created.id);
      expect(fetched.quickNotes).toContain(created.marker);
      expect(fetched.status).toBe('pending_review');
    } finally {
      await deleteInspection(request, created.id, sessionToken);
    }

    const afterCleanup = await request.get(`/api/inspections/${created.id}`);
    expect(afterCleanup.status()).toBe(404);
  });

  test('pendingInspection fixture supplies and removes a known pending record', async ({ pendingInspection, request }) => {
    const fetched = await getInspection(request, pendingInspection.id);
    expect(fetched.quickNotes).toContain(pendingInspection.marker);
    await pendingInspection.cleanup();
    const afterCleanup = await request.get(`/api/inspections/${pendingInspection.id}`);
    expect(afterCleanup.status()).toBe(404);
  });
});
