export const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';
export const API_ORIGIN = API_URL.replace(/\/api\/?$/, '');

const ACCESS_KEY = 'ruchi_access_token';
const REFRESH_KEY = 'ruchi_refresh_token';
const USER_KEY = 'ruchi_session_user';
export const AUTH_CHANGE_EVENT = 'ruchi-auth-changed';

export interface SessionPayload {
  accessToken: string;
  refreshToken: string;
  user?: unknown;
}

export function getSessionValue(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const fromSession = window.sessionStorage.getItem(key);
    if (fromSession) return fromSession;
    const fromLocal = window.localStorage.getItem(key);
    if (fromLocal) {
      window.sessionStorage.setItem(key, fromLocal);
    }
    return fromLocal;
  } catch {
    return null;
  }
}

export function setSessionAuth({ accessToken, refreshToken, user }: SessionPayload) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ACCESS_KEY, accessToken);
    window.localStorage.setItem(REFRESH_KEY, refreshToken);
    window.sessionStorage.setItem(ACCESS_KEY, accessToken);
    window.sessionStorage.setItem(REFRESH_KEY, refreshToken);
    if (user !== undefined) {
      const rawUser = JSON.stringify(user);
      window.localStorage.setItem(USER_KEY, rawUser);
      window.sessionStorage.setItem(USER_KEY, rawUser);
    }
    window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
  } catch {
    // ignore storage quota errors
  }
}

export function setStoredSessionUser(user: unknown) {
  if (typeof window === 'undefined') return;
  try {
    const raw = JSON.stringify(user);
    window.localStorage.setItem(USER_KEY, raw);
    window.sessionStorage.setItem(USER_KEY, raw);
  } catch {
    // ignore
  }
}

export function getStoredSessionUser<T = any>(): T | null {
  const raw = getSessionValue(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function clearSessionAuth() {
  if (typeof window === 'undefined') return;
  try {
    for (const key of [ACCESS_KEY, REFRESH_KEY, USER_KEY]) {
      window.localStorage.removeItem(key);
      window.sessionStorage.removeItem(key);
    }
    window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
  } catch {
    // ignore
  }
}

export function resolveImageUrl(url?: string | null): string {
  if (!url) return '/images/ruchi/cat-all-products.webp';
  const trimmed = url.trim();
  if (/^(javascript|vbscript|data):/i.test(trimmed)) return '/images/ruchi/cat-all-products.webp';
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
  if (trimmed.startsWith('/images/')) return trimmed;
  return `${API_ORIGIN}${trimmed.startsWith('/') ? '' : '/'}${trimmed}`;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

let inFlightRefresh: Promise<string | null> | null = null;

export async function refreshSessionTokens(): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  if (inFlightRefresh) return inFlightRefresh;

  const refreshToken = getSessionValue(REFRESH_KEY);
  if (!refreshToken) return null;

  inFlightRefresh = (async () => {
    try {
      const res = await fetch(`${API_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          clearSessionAuth();
        }
        return null;
      }
      const data = (await res.json()) as SessionPayload;
      if (!data?.accessToken || !data?.refreshToken) return null;
      setSessionAuth(data);
      return data.accessToken;
    } catch {
      return null;
    } finally {
      inFlightRefresh = null;
    }
  })();

  return inFlightRefresh;
}

const SKIP_REFRESH_PATHS = ['/auth/login', '/auth/register', '/auth/refresh', '/auth/send-verification-otp'];

export async function apiFetch<T>(path: string, options: RequestInit = {}, _retried = false): Promise<T> {
  let token = getSessionValue(ACCESS_KEY);
  if (!token && getSessionValue(REFRESH_KEY) && !SKIP_REFRESH_PATHS.some((p) => path.startsWith(p))) {
    token = await refreshSessionTokens();
  }

  const headers: Record<string, string> = {
    ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { ...options, headers });
  } catch {
    throw new ApiError(
      `Unable to reach the Ruchi API server (${API_URL}). Please ensure the backend service is running.`,
      0,
    );
  }

  if (res.status === 401 && !_retried && !SKIP_REFRESH_PATHS.some((p) => path.startsWith(p))) {
    const newToken = await refreshSessionTokens();
    if (newToken) {
      return apiFetch<T>(path, options, true);
    }
  }

  const text = await res.text();
  const data = text ? JSON.parse(text) : null;

  if (!res.ok) {
    const msg = Array.isArray(data?.message) ? data.message.join(', ') : data?.message || 'Request failed';
    throw new ApiError(msg, res.status);
  }
  return data as T;
}

export async function downloadAuthenticatedFile(path: string, filename: string, _retried = false): Promise<void> {
  let token = getSessionValue(ACCESS_KEY);
  if (!token && getSessionValue(REFRESH_KEY)) {
    token = await refreshSessionTokens();
  }
  const res = await fetch(`${API_URL}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (res.status === 401 && !_retried) {
    const fresh = await refreshSessionTokens();
    if (fresh) return downloadAuthenticatedFile(path, filename, true);
  }
  if (!res.ok) {
    throw new ApiError('Failed to download file', res.status);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
