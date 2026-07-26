import type { APIRequestContext, Page } from '@playwright/test';

import type { Inspection } from '../../../shared/schema';
import {
  buildQuickCaptureTestData,
  type QuickCaptureOverrides,
} from './testData';

interface AdminCredentials {
  username: string;
  password: string;
}

interface CsrfResponse {
  csrfToken?: string;
}

interface AdminLoginResponse {
  success?: boolean;
  message?: string;
  sessionToken?: string;
}

interface QuickCaptureResponse {
  success?: boolean;
  message?: string;
  data?: Inspection;
}

export interface CreatedQuickCapture {
  id: number;
  marker: string;
  inspection: Inspection;
}

type RequestTarget = APIRequestContext | Page;
let csrfRequestSequence = 0;

function isPage(target: RequestTarget): target is Page {
  return typeof (target as Page).goto === 'function';
}

function requestFor(target: RequestTarget): APIRequestContext {
  return isPage(target) ? target.request : target;
}

export function requireE2EAdminCredentials(
  env: NodeJS.ProcessEnv = process.env,
): AdminCredentials {
  const username = env.E2E_ADMIN_USERNAME?.trim();
  const password = env.E2E_ADMIN_PASSWORD?.trim();

  if (!username || !password) {
    throw new Error(
      'Admin integration tests require E2E_ADMIN_USERNAME and E2E_ADMIN_PASSWORD from the disposable test environment.',
    );
  }

  return { username, password };
}

export async function getCsrf(target: RequestTarget): Promise<string> {
  const cacheBuster = `${Date.now()}-${csrfRequestSequence++}`;
  const response = await requestFor(target).get(`/api/csrf-token?_=${cacheBuster}`);
  if (!response.ok()) {
    throw new Error(`Failed to obtain a CSRF token: HTTP ${response.status()}`);
  }

  const body = (await response.json()) as CsrfResponse;
  if (!body.csrfToken) {
    throw new Error('CSRF response did not include csrfToken');
  }

  return body.csrfToken;
}

export async function loginAsAdmin(target: RequestTarget): Promise<string> {
  const request = requestFor(target);
  const credentials = requireE2EAdminCredentials();
  const csrfToken = await getCsrf(target);
  const response = await request.post('/api/admin/login', {
    data: credentials,
    headers: { 'x-csrf-token': csrfToken },
  });
  const body = (await response.json()) as AdminLoginResponse;

  if (!response.ok() || !body.success || !body.sessionToken) {
    throw new Error(
      `Disposable admin login failed: HTTP ${response.status()} ${body.message ?? 'unknown response'}`,
    );
  }

  if (isPage(target)) {
    if (target.url() === 'about:blank') {
      await target.goto('/');
    }
    await target.evaluate(sessionToken => {
      localStorage.setItem('admin-session-token', sessionToken);
      localStorage.setItem('adminToken', sessionToken);
      sessionStorage.setItem('adminToken', sessionToken);
    }, body.sessionToken);
  }

  return body.sessionToken;
}

export async function createQuickCapture(
  request: APIRequestContext,
  overrides: QuickCaptureOverrides = {},
): Promise<CreatedQuickCapture> {
  const { marker, payload } = buildQuickCaptureTestData(overrides);
  const csrfToken = await getCsrf(request);
  const response = await request.post('/api/inspections/quick-capture', {
    data: payload,
    headers: { 'x-csrf-token': csrfToken },
  });
  const body = (await response.json()) as QuickCaptureResponse;

  if (!response.ok() || !body.success || !body.data?.id) {
    throw new Error(
      `Quick Capture fixture creation failed: HTTP ${response.status()} ${body.message ?? 'unknown response'}`,
    );
  }

  return {
    id: body.data.id,
    marker,
    inspection: body.data,
  };
}

export async function getInspection(
  request: APIRequestContext,
  id: number,
): Promise<Inspection> {
  const response = await request.get(`/api/inspections/${id}`);
  if (!response.ok()) {
    throw new Error(`Failed to fetch inspection ${id}: HTTP ${response.status()}`);
  }
  return (await response.json()) as Inspection;
}

export async function deleteInspection(
  request: APIRequestContext,
  id: number,
  sessionToken?: string,
): Promise<void> {
  const adminToken = sessionToken ?? (await loginAsAdmin(request));
  const csrfToken = await getCsrf(request);
  const response = await request.delete(`/api/inspections/${id}`, {
    headers: {
      Authorization: `Bearer ${adminToken}`,
      'x-csrf-token': csrfToken,
    },
  });

  if (!response.ok()) {
    throw new Error(`Failed to delete inspection ${id}: HTTP ${response.status()}`);
  }
}
