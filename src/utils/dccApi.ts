import { auth } from '../firebase';

// In-memory Bearer token for manual username+PIN login (never stored in localStorage/sessionStorage)
let inMemoryManualToken: string | null = null;

export function setManualSessionToken(token: string | null): void {
  inMemoryManualToken = token && token.trim() ? token.trim() : null;
}

export function getManualSessionToken(): string | null {
  return inMemoryManualToken;
}

export function clearManualSessionToken(): void {
  inMemoryManualToken = null;
}

export async function apiFetch<T = any>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const user = auth.currentUser;
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (user) {
    const idToken = await user.getIdToken();
    headers.set('Authorization', `Bearer ${idToken}`);
  } else if (inMemoryManualToken) {
    headers.set('Authorization', `Bearer ${inMemoryManualToken}`);
  }

  const res = await fetch(url, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}
