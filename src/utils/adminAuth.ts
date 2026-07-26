const ADMIN_TOKEN_LOCAL_STORAGE_KEY = 'admin-session-token';
const ADMIN_TOKEN_SESSION_STORAGE_KEY = 'adminToken';

function safeGet(storage: Storage | undefined, key: string): string | null {
  try {
    return storage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function safeSet(storage: Storage | undefined, key: string, value: string): void {
  try {
    storage?.setItem(key, value);
  } catch {
    // Storage can be unavailable in private mode or during SSR-like tests.
  }
}

function safeRemove(storage: Storage | undefined, key: string): void {
  try {
    storage?.removeItem(key);
  } catch {
    // Storage can be unavailable in private mode or during SSR-like tests.
  }
}

function getLocalStorage(): Storage | undefined {
  return typeof window === 'undefined' ? undefined : window.localStorage;
}

function getSessionStorage(): Storage | undefined {
  return typeof window === 'undefined' ? undefined : window.sessionStorage;
}

export function getAdminToken(): string | null {
  return (
    safeGet(getSessionStorage(), ADMIN_TOKEN_SESSION_STORAGE_KEY) ||
    safeGet(getLocalStorage(), ADMIN_TOKEN_LOCAL_STORAGE_KEY)
  );
}

export function setAdminToken(token: string): void {
  // Keep both keys during migration because older components/tests used adminToken.
  safeSet(getLocalStorage(), ADMIN_TOKEN_LOCAL_STORAGE_KEY, token);
  safeSet(getSessionStorage(), ADMIN_TOKEN_SESSION_STORAGE_KEY, token);
}

export function clearAdminToken(): void {
  safeRemove(getLocalStorage(), ADMIN_TOKEN_LOCAL_STORAGE_KEY);
  safeRemove(getSessionStorage(), ADMIN_TOKEN_SESSION_STORAGE_KEY);
}

export const adminTokenKeys = {
  localStorage: ADMIN_TOKEN_LOCAL_STORAGE_KEY,
  sessionStorage: ADMIN_TOKEN_SESSION_STORAGE_KEY,
} as const;
