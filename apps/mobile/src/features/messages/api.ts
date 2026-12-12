import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useIsFocused } from 'expo-router';
import { useCallback } from 'react';

import { useSession } from '@/features/auth/session-store';
import { api, errorMessage, type Schemas } from '@/lib/api/client';

export type Thread = Schemas['ThreadOut'];
export type Message = Schemas['MessageOut'];
export type ThreadDetail = Schemas['ThreadDetail'];
export type Contact = Schemas['Contact'];
export type ReplyDraft = Schemas['TextDraftOut'];

export const messageKeys = {
  all: ['messages'] as const,
  threads: ['messages', 'threads'] as const,
  unread: ['messages', 'unread'] as const,
  contacts: ['messages', 'contacts'] as const,
  thread: (id: string) => ['messages', 'thread', id] as const,
};

/** Messages sent from this phone that the server hasn't confirmed yet. */
const LOCAL = 'local-';
export const isSending = (m: Message) => m.id.startsWith(LOCAL);

function unwrap<T>({ data, error }: { data?: T; error?: unknown }): T {
  if (data === undefined) throw new Error(errorMessage(error));
  return data;
}

/** Which side of a conversation the signed-in person is on. */
export function useSide(): 'patient' | 'doctor' {
  return useSession((s) => (s.user?.role === 'doctor' ? 'doctor' : 'patient'));
}

/** The conversation list; checks for new messages every 15s while the screen is in front. */
export function useThreads() {
  const focused = useIsFocused();
  return useQuery({
    queryKey: messageKeys.threads,
    queryFn: async () => unwrap(await api.GET('/messages/threads')),
    refetchInterval: focused ? 15_000 : false,
  });
}

/** How many conversations have something unread (for the bell on the home screen). */
export function useUnread(enabled = true) {
  const focused = useIsFocused();
  return useQuery({
    queryKey: messageKeys.unread,
    enabled,
    queryFn: async () => unwrap(await api.GET('/messages/unread')),
    refetchInterval: focused && enabled ? 15_000 : false,
  });
}

export function useContacts(enabled = true) {
  return useQuery({
    queryKey: messageKeys.contacts,
    enabled,
    // Mounted by the messages hero and again by the "New message" sheet; who you can message
    // rarely changes (starting a thread invalidates it).
    staleTime: 2 * 60_000,
    queryFn: async () => unwrap(await api.GET('/messages/contacts')),
  });
}

/** One conversation, refreshed every 8s while open. Opening it marks it read on the server. */
export function useThread(id: string) {
  const qc = useQueryClient();
  const focused = useIsFocused();
  return useQuery({
    queryKey: messageKeys.thread(id),
    queryFn: async () => {
      const detail = unwrap(await api.GET('/messages/threads/{thread_id}', { params: { path: { thread_id: id } } }));
      // Keep the list in step, and refresh the unread count if this one was unread there.
      const listed = qc.getQueryData<Thread[]>(messageKeys.threads)?.find((t) => t.id === id);
      qc.setQueryData<Thread[]>(messageKeys.threads, (xs) => xs?.map((t) => (t.id === id ? { ...detail.thread, unread: false } : t)));
      if (!listed || listed.unread) void qc.invalidateQueries({ queryKey: messageKeys.unread });
      // Keep messages that are still on their way, so a refresh doesn't hide them.
      const sending = qc.getQueryData<ThreadDetail>(messageKeys.thread(id))?.messages.filter(isSending) ?? [];
      return sending.length ? { ...detail, messages: [...detail.messages, ...sending] } : detail;
    },
    refetchInterval: focused ? 8_000 : false,
  });
}

/** Opens (or creates) the conversation with a doctor (for patients) or a patient (for doctors). */
export function useStartThread() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: { practitioner_id: string } | { patient_id: string }) =>
      unwrap(await api.POST('/messages/threads', { body })),
    onSuccess: (thread) => {
      qc.setQueryData<Thread[]>(messageKeys.threads, (xs) => (xs ? [thread, ...xs.filter((t) => t.id !== thread.id)] : xs));
      void qc.invalidateQueries({ queryKey: messageKeys.contacts });
    },
  });
}

/** Starts a conversation with a patient's doctor and opens it. */
export function useMessageDoctor() {
  const start = useStartThread();
  const { mutate } = start;
  const open = useCallback(
    (practitionerId: string) =>
      mutate(
        { practitioner_id: practitionerId },
        { onSuccess: (thread) => router.push({ pathname: '/messages/[id]', params: { id: thread.id } }) },
      ),
    [mutate],
  );
  return { open, pending: start.isPending, error: start.error?.message ?? null };
}

/** Sends a message, showing it straight away; it's taken back out if sending fails. */
export function useSendMessage(threadId: string) {
  const qc = useQueryClient();
  const side = useSide();
  const key = messageKeys.thread(threadId);
  return useMutation({
    mutationFn: async ({ body, draftId }: { body: string; draftId?: string | null; localId: string }) =>
      unwrap(
        await api.POST('/messages/threads/{thread_id}/messages', {
          params: { path: { thread_id: threadId } },
          body: { body, draft_id: draftId ?? null },
        }),
      ),
    onMutate: async ({ body, localId }) => {
      await qc.cancelQueries({ queryKey: key });
      const local: Message = {
        id: localId,
        sender: side,
        body,
        created_at: new Date().toISOString(),
        time_label: '',
        mine: true,
      };
      qc.setQueryData<ThreadDetail>(key, (d) => (d ? { ...d, messages: [...d.messages, local] } : d));
    },
    onError: (_e, { localId }) => {
      qc.setQueryData<ThreadDetail>(key, (d) => (d ? { ...d, messages: d.messages.filter((m) => m.id !== localId) } : d));
    },
    onSuccess: (sent, { localId }) => {
      qc.setQueryData<ThreadDetail>(key, (d) =>
        d ? { ...d, messages: [...d.messages.filter((m) => m.id !== localId && m.id !== sent.id), sent] } : d,
      );
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: messageKeys.threads });
    },
  });
}

export function newLocalId(): string {
  return `${LOCAL}${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Doctors only: the copilot drafts a reply from the conversation and the patient's records. */
export function useReplyDraft(threadId: string) {
  return useMutation({
    mutationFn: async () =>
      unwrap(await api.POST('/copilot/threads/{thread_id}/reply-draft', { params: { path: { thread_id: threadId } } })),
  });
}
