import { useSession } from '@/features/auth/session-store';

import { apiBaseUrl } from './base-url';
import { refreshSession } from './client';

/**
 * A file on the phone (a picked document, a photo, a recording) as a form part.
 *
 * Uploads go through React Native's own networking (XMLHttpRequest), which sends the file
 * straight from the phone's storage. The app's fetch is Expo's, which would have to read
 * the file in JavaScript first, and Expo Go doesn't let the app read files the document
 * picker keeps in Expo Go's own folders ("Missing 'READ' permission").
 */
export function filePart(uri: string, name: string, type: string): Blob {
  return { uri, name, type } as unknown as Blob;
}

type Sent = { status: number; body: unknown };

function send(path: string, form: FormData): Promise<Sent | null> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${apiBaseUrl}${path}`);
    const token = useSession.getState().accessToken;
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.timeout = 120_000;
    xhr.onload = () => {
      let body: unknown = null;
      try {
        body = JSON.parse(xhr.responseText);
      } catch {
        // Not JSON (e.g. a proxy error page): treated as a failed upload below.
      }
      resolve({ status: xhr.status, body });
    };
    xhr.onerror = () => resolve(null);
    xhr.ontimeout = () => resolve(null);
    xhr.send(form);
  });
}

/**
 * Posts a multipart form to the API, signed in, refreshing the session once if it has
 * expired. Returns `{ data }` or `{ error }` like the typed client; a network failure
 * gives an empty error, so callers show their own message.
 */
export async function uploadForm<T>(path: string, makeForm: () => FormData): Promise<{ data?: T; error?: unknown }> {
  let sent = await send(path, makeForm());
  if (sent?.status === 401 && useSession.getState().refreshToken && (await refreshSession())) {
    sent = await send(path, makeForm());
  }
  if (sent && sent.status >= 200 && sent.status < 300) return { data: sent.body as T };
  return { error: sent?.body };
}
