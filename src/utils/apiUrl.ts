const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

const NATIVE_SESSION_KEY = 'drivecast_native_spotify_sid';

export function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

export function getApiOrigin(): string | null {
  if (typeof window === 'undefined') return null;
  if (!API_BASE) return window.location.origin;
  try {
    return new URL(API_BASE, window.location.origin).origin;
  } catch {
    return window.location.origin;
  }
}

export function isCrossOriginApi(): boolean {
  if (typeof window === 'undefined' || !API_BASE) return false;
  const apiOrigin = getApiOrigin();
  return Boolean(apiOrigin && apiOrigin !== window.location.origin);
}

export function getStoredNativeSession(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage.getItem(NATIVE_SESSION_KEY);
  } catch {
    return null;
  }
}

export function setStoredNativeSession(token: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (token) window.sessionStorage.setItem(NATIVE_SESSION_KEY, token);
    else window.sessionStorage.removeItem(NATIVE_SESSION_KEY);
  } catch {
    // ignore storage errors
  }
}

export function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  const nativeToken = isCrossOriginApi() ? getStoredNativeSession() : null;
  if (nativeToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${nativeToken}`);
  }
  return fetch(apiUrl(path), {
    ...init,
    headers,
    credentials: init.credentials ?? 'include',
  });
}
