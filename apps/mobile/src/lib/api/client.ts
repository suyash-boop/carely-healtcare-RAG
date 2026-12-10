import createClient from 'openapi-fetch';

import { useSession } from '@/features/auth/session-store';

import { apiBaseUrl } from './base-url';
import type { components, paths } from './schema';

export type Schemas = components['schemas'];

/** The API's standard error body: {"error": {"code", "message", "details"}}. */
export type ApiError = { error: { code: string; message: string; details?: unknown } };

let refreshing: Promise<boolean> | null = null;

/**
 * Swaps the stored refresh token for new tokens. Concurrent callers share one request,
 * because refresh tokens rotate and a second use would end the session.
 */
export function refreshSession(): Promise<boolean> {
  if (refreshing) return refreshing;
  refreshing = (async () => {
    const { refreshToken, setSession, clear } = useSession.getState();
    if (!refreshToken) return false;
    try {
      const res = await fetch(`${apiBaseUrl}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
      if (!res.ok) {
        if (res.status === 401) await clear();
        return false;
      }
      await setSession(await res.json());
      return true;
    } catch {
      return false;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

/** Adds the access token; if it has expired, refreshes once and repeats the request. */
async function authFetch(request: Request): Promise<Response> {
  const retry = request.clone();
  const withToken = (req: Request) => {
    const token = useSession.getState().accessToken;
    if (token) req.headers.set('Authorization', `Bearer ${token}`);
    return req;
  };

  const response = await fetch(withToken(request));
  const isAuthCall = new URL(request.url).pathname.startsWith('/auth/');
  if (response.status !== 401 || isAuthCall || !useSession.getState().refreshToken) return response;

  const refreshed = await refreshSession();
  if (!refreshed) return response;
  return fetch(withToken(retry));
}

/** Typed API client. Paths, params and responses come from FastAPI's OpenAPI schema. */
export const api = createClient<paths>({ baseUrl: apiBaseUrl, fetch: authFetch });

/** A readable message from an API error, for showing under a form. */
export function errorMessage(error: unknown, fallback = 'Something went wrong. Try again.'): string {
  if (error && typeof error === 'object' && 'error' in error) {
    const message = (error as ApiError).error?.message;
    if (message) return message;
  }
  if (error && typeof error === 'object' && 'detail' in error) {
    // FastAPI validation errors before our handler wraps them.
    return fallback;
  }
  return fallback;
}

export function errorCode(error: unknown): string | undefined {
  if (error && typeof error === 'object' && 'error' in error) return (error as ApiError).error?.code;
  return undefined;
}
