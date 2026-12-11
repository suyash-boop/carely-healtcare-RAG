import { fetch as streamingFetch } from 'expo/fetch';

import { useSession } from '@/features/auth/session-store';
import { apiBaseUrl } from '@/lib/api/base-url';
import { refreshSession, type Schemas } from '@/lib/api/client';

export type ChatMessage = Schemas['ChatMessageOut'];

export type Stage = 'safety' | 'understanding' | 'searching' | 'writing' | 'checking' | 'booking';

export type StreamEvent =
  | { type: 'user'; message: ChatMessage }
  | { type: 'status'; stage: Stage }
  | { type: 'sources'; count: number }
  | { type: 'delta'; text: string }
  | { type: 'rewrite' }
  | { type: 'emergency'; kind: string; title: string; steps: string[]; numbers: { label: string; number: string }[] }
  | { type: 'done'; message: ChatMessage };

/** Splits a server-sent-events buffer into complete events; returns what's left over. */
export function parseEvents(buffer: string): { events: StreamEvent[]; rest: string } {
  const events: StreamEvent[] = [];
  const blocks = buffer.split('\n\n');
  const rest = blocks.pop() ?? '';
  for (const block of blocks) {
    let name = 'message';
    let data = '';
    for (const line of block.split('\n')) {
      if (line.startsWith('event: ')) name = line.slice(7).trim();
      else if (line.startsWith('data: ')) data += line.slice(6);
    }
    if (!data) continue;
    const payload = JSON.parse(data) as Record<string, unknown>;
    if (name === 'user' || name === 'done') {
      events.push({ type: name, message: payload as unknown as ChatMessage });
    } else {
      events.push({ type: name, ...payload } as StreamEvent);
    }
  }
  return { events, rest };
}

/**
 * Sends a message and calls `onEvent` for each event as it arrives. Uses Expo's fetch,
 * which can read a response while it's still streaming on phones as well as on the web.
 */
export async function sendMessage(
  sessionId: string,
  text: string,
  onEvent: (e: StreamEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const url = `${apiBaseUrl}/assistant/sessions/${sessionId}/messages`;
  const post = () =>
    streamingFetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'text/event-stream',
        Authorization: `Bearer ${useSession.getState().accessToken ?? ''}`,
      },
      body: JSON.stringify({ text }),
      signal,
    });

  let res = await post();
  if (res.status === 401 && (await refreshSession())) res = await post();
  if (!res.ok || !res.body) {
    let message = 'The assistant couldn’t be reached. Try again.';
    try {
      const body = (await res.json()) as { error?: { message?: string } };
      message = body.error?.message ?? message;
    } catch {
      // not JSON
    }
    throw new Error(message);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const { events, rest } = parseEvents(buffer);
    buffer = rest;
    events.forEach(onEvent);
  }
  if (buffer.trim()) parseEvents(`${buffer}\n\n`).events.forEach(onEvent);
}

export const STAGE_LABEL: Record<Stage, string> = {
  safety: 'Reading your message…',
  understanding: 'Understanding your question…',
  searching: 'Looking through the hospital’s library…',
  writing: 'Writing an answer…',
  checking: 'Checking every sentence against the sources…',
  booking: 'Finding a free time…',
};

/** Splits answer text into plain runs and citation labels ("[S1]" -> "S1"). */
export function splitCitations(text: string): ({ text: string } | { label: string })[] {
  const parts: ({ text: string } | { label: string })[] = [];
  const re = /\[(S|R)(\d+)\]/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m.index > last) parts.push({ text: text.slice(last, m.index) });
    parts.push({ label: `${m[1]}${m[2]}` });
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push({ text: text.slice(last) });
  return parts;
}
