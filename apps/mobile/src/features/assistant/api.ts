import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useState } from 'react';

import { visitKeys } from '@/features/visits/api';
import { api, errorMessage } from '@/lib/api/client';

import { sendMessage, type ChatMessage, type Stage, type StreamEvent } from './stream';

export const chatKeys = {
  status: ['assistant', 'status'] as const,
  sessions: ['assistant', 'sessions'] as const,
  messages: (id: string) => ['assistant', 'messages', id] as const,
};

function unwrap<T>({ data, error }: { data?: T; error?: unknown }): T {
  if (data === undefined) throw new Error(errorMessage(error));
  return data;
}

export function useAssistantStatus() {
  return useQuery({ queryKey: chatKeys.status, queryFn: async () => unwrap(await api.GET('/assistant/status')) });
}

export function useChatSessions() {
  return useQuery({ queryKey: chatKeys.sessions, queryFn: async () => unwrap(await api.GET('/assistant/sessions')) });
}

export function useChatMessages(id: string | null) {
  return useQuery({
    queryKey: chatKeys.messages(id ?? 'none'),
    enabled: id != null,
    queryFn: async () =>
      unwrap(await api.GET('/assistant/sessions/{session_id}/messages', { params: { path: { session_id: id! } } })),
  });
}

export function useStartChat() {
  return useMutation({ mutationFn: async () => unwrap(await api.POST('/assistant/sessions')) });
}

export function useConfirmBooking(sessionId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ messageId, option }: { messageId: string; option?: number }) =>
      unwrap(
        await api.POST('/assistant/messages/{message_id}/confirm', {
          params: { path: { message_id: messageId }, query: option == null ? {} : { option } },
        }),
      ),
    onSuccess: (msg) => {
      if (sessionId) {
        qc.setQueryData<ChatMessage[]>(chatKeys.messages(sessionId), (xs) => xs?.map((m) => (m.id === msg.id ? msg : m)));
      }
      void qc.invalidateQueries({ queryKey: visitKeys.all });
      void qc.invalidateQueries({ queryKey: visitKeys.home });
    },
  });
}

export function useFeedback(sessionId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ messageId, helpful }: { messageId: string; helpful: boolean }) => {
      const { error, response } = await api.POST('/assistant/messages/{message_id}/feedback', {
        params: { path: { message_id: messageId } },
        body: { helpful, note: null },
      });
      if (!response.ok) throw new Error(errorMessage(error));
      return { messageId, helpful };
    },
    onSuccess: ({ messageId, helpful }) => {
      if (sessionId) {
        qc.setQueryData<ChatMessage[]>(chatKeys.messages(sessionId), (xs) =>
          xs?.map((m) => (m.id === messageId ? { ...m, helpful } : m)),
        );
      }
    },
  });
}

export type Pending = {
  stage: Stage;
  text: string;
  sources: number;
  emergency?: Extract<StreamEvent, { type: 'emergency' }>;
};

/**
 * One conversation: saved messages from the server, plus the reply being written now.
 * Creates the conversation on the first message.
 */
export function useChat(initialId: string | null, onEmergency?: (e: Extract<StreamEvent, { type: 'emergency' }>) => void) {
  const qc = useQueryClient();
  const [sessionId, setSessionId] = useState<string | null>(initialId);
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState<string | null>(null);
  const history = useChatMessages(sessionId);
  const start = useStartChat();
  const abort = useRef<AbortController | null>(null);

  const append = useCallback(
    (id: string, msg: ChatMessage) =>
      qc.setQueryData<ChatMessage[]>(chatKeys.messages(id), (xs) => [...(xs ?? []).filter((m) => m.id !== msg.id), msg]),
    [qc],
  );

  /** Sends a message; resolves to the assistant's reply once it's finished (or null). */
  const send = useCallback(
    async (
      text: string,
      spoken?: { language: string | null },
      attachmentIds: string[] = [],
    ): Promise<ChatMessage | null> => {
      const clean = text.trim();
      if ((!clean && !attachmentIds.length) || pending) return null;
      setError(null);
      let id = sessionId;
      let reply: ChatMessage | null = null;
      try {
        if (!id) {
          id = (await start.mutateAsync()).id;
          qc.setQueryData<ChatMessage[]>(chatKeys.messages(id), []);
          setSessionId(id);
        }
        const sid = id;
        setPending({ stage: 'safety', text: '', sources: 0 });
        abort.current = new AbortController();
        await sendMessage(
          sid,
          clean,
          (e) => {
            switch (e.type) {
              case 'user':
              case 'done':
                append(sid, e.message);
                if (e.type === 'done') {
                  reply = e.message;
                  setPending(null);
                }
                break;
              case 'status':
                setPending((p) => (p ? { ...p, stage: e.stage } : p));
                break;
              case 'sources':
                setPending((p) => (p ? { ...p, sources: e.count } : p));
                break;
              case 'delta':
                setPending((p) => (p ? { ...p, text: p.text + e.text } : p));
                break;
              case 'rewrite':
                setPending((p) => (p ? { ...p, text: '' } : p));
                break;
              case 'emergency':
                setPending((p) => (p ? { ...p, emergency: e } : p));
                onEmergency?.(e);
                break;
            }
          },
          abort.current.signal,
          spoken,
          attachmentIds,
        );
        void qc.invalidateQueries({ queryKey: chatKeys.sessions });
        void qc.invalidateQueries({ queryKey: chatKeys.status });
      } catch (e) {
        setError(e instanceof Error ? e.message : 'The assistant couldn’t be reached. Try again.');
      } finally {
        setPending(null);
        abort.current = null;
      }
      return reply;
    },
    [append, onEmergency, pending, qc, sessionId, start],
  );

  const reset = useCallback(() => {
    abort.current?.abort();
    setPending(null);
    setError(null);
    setSessionId(null);
  }, []);

  const open = useCallback((id: string) => {
    abort.current?.abort();
    setPending(null);
    setError(null);
    setSessionId(id);
  }, []);

  return { sessionId, messages: history.data ?? [], loading: history.isPending && sessionId != null, pending, error, send, reset, open };
}
