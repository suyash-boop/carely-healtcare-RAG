import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';

import { clinicKeys, type Encounter, type PrescriptionItemIn } from '@/features/clinical/api';
import { api, errorCode, errorMessage, type Schemas } from '@/lib/api/client';

export type CopilotStatus = Schemas['CopilotStatus'];
export type Inbox = Schemas['Inbox'];
export type Escalation = Schemas['EscalationOut'];
export type EscalationDetail = Schemas['EscalationDetail'];
export type ChatLine = Schemas['ChatLine'];
export type Summary = Schemas['SummaryOut'];
export type SummaryState = Schemas['PatientSummaryState'];
export type Point = Schemas['PointOut'];
export type SourceRef = Schemas['SourceRef'];
export type RxCheck = Schemas['RxCheckOut'];
export type RxWarning = Schemas['RxWarningOut'];
export type VisitDraft = Schemas['VisitDraftOut'];
export type TextDraft = Schemas['TextDraftOut'];

export const copilotKeys = {
  all: ['copilot'] as const,
  inbox: ['copilot', 'inbox'] as const,
  escalations: (handled: boolean) => ['copilot', 'escalations', handled] as const,
  escalation: (id: string) => ['copilot', 'escalation', id] as const,
  summary: (patientId: string) => ['copilot', 'summary', patientId] as const,
};

/**
 * An API error that keeps its HTTP status and error code, so screens can tell "the copilot
 * can't run" (503) and "re-run the check" (409) apart from other failures.
 */
export class CopilotRequestError extends Error {
  status: number;
  code: string | undefined;
  constructor(message: string, status: number, code: string | undefined) {
    super(message);
    this.name = 'CopilotRequestError';
    this.status = status;
    this.code = code;
  }
}

function unwrap<T>({ data, error, response }: { data?: T; error?: unknown; response: Response }): T {
  if (data === undefined) {
    throw new CopilotRequestError(errorMessage(error), response.status, errorCode(error));
  }
  return data;
}

/** The copilot couldn't run (no consent, no key, daily limit). The doctor carries on without it. */
export function isUnavailable(error: unknown): boolean {
  return error instanceof CopilotRequestError && error.status === 503;
}

/* --- Inbox and alerts ---------------------------------------------------------------------- */

export function useCopilotInbox() {
  return useQuery({
    queryKey: copilotKeys.inbox,
    queryFn: async () => unwrap(await api.GET('/copilot/inbox')),
    refetchInterval: 45_000,
  });
}

export function useEscalations(includeHandled: boolean, enabled = true) {
  return useQuery({
    queryKey: copilotKeys.escalations(includeHandled),
    enabled,
    queryFn: async () =>
      unwrap(await api.GET('/copilot/escalations', { params: { query: { include_handled: includeHandled } } })),
  });
}

export function useEscalation(id: string) {
  return useQuery({
    queryKey: copilotKeys.escalation(id),
    queryFn: async () =>
      unwrap(await api.GET('/copilot/escalations/{escalation_id}', { params: { path: { escalation_id: id } } })),
  });
}

export function useHandleEscalation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) =>
      unwrap(await api.POST('/copilot/escalations/{escalation_id}/handle', { params: { path: { escalation_id: id } } })),
    onSuccess: (esc) => {
      qc.setQueryData<EscalationDetail>(copilotKeys.escalation(esc.id), (d) => (d ? { ...d, escalation: esc } : d));
      qc.setQueryData<Inbox>(copilotKeys.inbox, (d) =>
        d ? { ...d, escalations: d.escalations.filter((e) => e.id !== esc.id) } : d,
      );
      void qc.invalidateQueries({ queryKey: copilotKeys.all });
    },
  });
}

export { sortEscalations } from './format';

/* --- Messaging (screens live in /messages) ------------------------------------------------- */

/**
 * The messages list. Typed loosely: on Windows the dev server's incremental route-type update
 * can list it as "/messages/index" until it restarts.
 */
export const MESSAGES_HREF = '/messages' as Href;

/** Opens the conversation with a patient, starting one if there isn't one yet. */
export function useMessagePatient() {
  return useMutation({
    mutationFn: async ({ patientId, threadId }: { patientId: string; threadId?: string | null }) => {
      if (threadId) return threadId;
      const thread = unwrap(await api.POST('/messages/threads', { body: { patient_id: patientId } }));
      return thread.id;
    },
    onSuccess: (id) => router.push({ pathname: '/messages/[id]', params: { id } }),
  });
}

/* --- Patient summary ----------------------------------------------------------------------- */

export function usePatientSummary(patientId: string) {
  return useQuery({
    queryKey: copilotKeys.summary(patientId),
    queryFn: async () =>
      unwrap(await api.GET('/copilot/patients/{patient_id}/summary', { params: { path: { patient_id: patientId } } })),
  });
}

/** Writes the summary (or returns the up-to-date one). Takes 10 to 20 seconds. */
export function useMakeSummary(patientId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () =>
      unwrap(await api.POST('/copilot/patients/{patient_id}/summary', { params: { path: { patient_id: patientId } } })),
    onSuccess: (summary) =>
      qc.setQueryData<SummaryState>(copilotKeys.summary(patientId), (s) => ({
        status: s?.status ?? { available: true, reason: null, code: 'ok' },
        summary,
      })),
    onError: (e) => {
      // The reason it can't run may have changed (limit reached, consent withdrawn).
      if (isUnavailable(e)) void qc.invalidateQueries({ queryKey: copilotKeys.summary(patientId) });
    },
  });
}

/* --- Visit: prescription check, signing, write-up ------------------------------------------ */

export function useCheckPrescription(encounterId: string) {
  return useMutation({
    mutationFn: async (items: PrescriptionItemIn[]) =>
      unwrap(
        await api.POST('/copilot/encounters/{encounter_id}/prescription-check', {
          params: { path: { encounter_id: encounterId } },
          body: { items },
        }),
      ),
  });
}

/**
 * Signs the prescription, keeping the error code so the screen can react to
 * check_outdated (re-check) and warnings_unacknowledged (show the warnings again).
 */
export function useSignChecked(encounterId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: Schemas['PrescriptionIn']) =>
      unwrap(
        await api.POST('/doctor/encounters/{encounter_id}/prescriptions', {
          params: { path: { encounter_id: encounterId } },
          body,
        }),
      ),
    onSuccess: (encounter: Encounter) => {
      qc.setQueryData(clinicKeys.encounter(encounter.id), encounter);
      void qc.invalidateQueries({ queryKey: clinicKeys.doctorAll, refetchType: 'none' });
      void qc.invalidateQueries({ queryKey: clinicKeys.today });
      void qc.invalidateQueries({ queryKey: ['copilot', 'summary'], refetchType: 'none' });
    },
  });
}

export function useVisitDraft(encounterId: string) {
  return useMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/copilot/encounters/{encounter_id}/visit-draft', {
          params: { path: { encounter_id: encounterId } },
        }),
      ),
  });
}

/* --- Shift handover ------------------------------------------------------------------------ */

export function useHandover() {
  return useMutation({ mutationFn: async () => unwrap(await api.POST('/copilot/handover')) });
}
