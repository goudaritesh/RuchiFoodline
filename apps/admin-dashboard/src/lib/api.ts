export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000/api';

const ADMIN_TOKEN_KEY = 'ruchi_admin_token';
const ADMIN_REFRESH_KEY = 'ruchi_admin_refresh_token';
const ADMIN_USER_KEY = 'ruchi_admin_user';
export const ADMIN_AUTH_EVENT = 'ruchi-admin-auth-changed';

export class AdminApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function getAdminStorage(key: string): string | null {
  try {
    const s = window.sessionStorage.getItem(key);
    if (s) return s;
    const l = window.localStorage.getItem(key);
    if (l) window.sessionStorage.setItem(key, l);
    return l;
  } catch {
    return null;
  }
}

export function setAdminSession(payload: { accessToken: string; refreshToken?: string; user?: unknown }) {
  try {
    window.localStorage.setItem(ADMIN_TOKEN_KEY, payload.accessToken);
    window.sessionStorage.setItem(ADMIN_TOKEN_KEY, payload.accessToken);
    if (payload.refreshToken) {
      window.localStorage.setItem(ADMIN_REFRESH_KEY, payload.refreshToken);
      window.sessionStorage.setItem(ADMIN_REFRESH_KEY, payload.refreshToken);
    }
    if (payload.user !== undefined) {
      const raw = JSON.stringify(payload.user);
      window.localStorage.setItem(ADMIN_USER_KEY, raw);
      window.sessionStorage.setItem(ADMIN_USER_KEY, raw);
    }
  } catch {
    // ignore storage errors
  }
}

export function getAdminUser<T = any>(): T | null {
  const raw = getAdminStorage(ADMIN_USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function clearAdminSession() {
  try {
    for (const key of [ADMIN_TOKEN_KEY, ADMIN_REFRESH_KEY, ADMIN_USER_KEY]) {
      window.localStorage.removeItem(key);
      window.sessionStorage.removeItem(key);
    }
    window.dispatchEvent(new Event(ADMIN_AUTH_EVENT));
  } catch {
    // ignore
  }
}

let adminRefreshPromise: Promise<string | null> | null = null;

export async function refreshAdminToken(): Promise<string | null> {
  if (adminRefreshPromise) return adminRefreshPromise;
  const refreshToken = getAdminStorage(ADMIN_REFRESH_KEY);
  if (!refreshToken) return null;

  adminRefreshPromise = (async () => {
    try {
      const res = await fetch(`${API_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) clearAdminSession();
        return null;
      }
      const data = await res.json();
      if (!data?.accessToken) return null;
      setAdminSession({ accessToken: data.accessToken, refreshToken: data.refreshToken, user: data.user });
      return data.accessToken as string;
    } catch {
      return null;
    } finally {
      adminRefreshPromise = null;
    }
  })();

  return adminRefreshPromise;
}

export async function apiFetch<T>(path: string, options: RequestInit = {}, _retried = false): Promise<T> {
  let token = getAdminStorage(ADMIN_TOKEN_KEY);
  if (!token && getAdminStorage(ADMIN_REFRESH_KEY) && !path.startsWith('/auth/login')) {
    token = await refreshAdminToken();
  }
  const headers: Record<string, string> = {
    ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { ...options, headers });
  } catch {
    throw new AdminApiError(
      `Unable to reach the Ruchi API server (${API_URL}). Please ensure the backend service is running.`,
      0,
    );
  }
  if (res.status === 401 && !_retried && !path.startsWith('/auth/login')) {
    const newToken = await refreshAdminToken();
    if (newToken) return apiFetch<T>(path, options, true);
    clearAdminSession();
  }

  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) {
    throw new AdminApiError(
      Array.isArray(data?.message) ? data.message.join(', ') : data?.message || 'API error',
      res.status,
    );
  }
  return data as T;
}

export async function downloadProtectedFile(path: string, filename: string, _retried = false): Promise<void> {
  const token = getAdminStorage(ADMIN_TOKEN_KEY);
  const res = await fetch(`${API_URL}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (res.status === 401 && !_retried) {
    const newToken = await refreshAdminToken();
    if (newToken) return downloadProtectedFile(path, filename, true);
  }
  if (!res.ok) throw new Error('Download failed');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
