import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, errorMessage, type Schemas } from '@/lib/api/client';
import { apiBaseUrl } from '@/lib/api/base-url';

export type PatientBrief = Schemas['PatientBrief'];
export type QueueVisit = Schemas['QueueVisit'];
export type QueueResult = Schemas['QueueResult'];
export type DoctorToday = Schemas['DoctorToday'];
export type ScheduleDay = Schemas['ScheduleDay'];
export type MyPatient = Schemas['MyPatient'];
export type PatientChart = Schemas['PatientChart'];
export type Encounter = Schemas['EncounterOut'];
export type Vitals = Schemas['VitalsOut'];
export type VitalsIn = Schemas['VitalsIn'];
export type Prescription = Schemas['PrescriptionOut'];
export type PrescriptionItem = Schemas['MedicationRequestOut'];
export type PrescriptionItemIn = Schemas['PrescriptionItemIn'];
export type LabOrder = Schemas['LabOrderOut'];
export type LabTest = Schemas['LabTestOut'];
export type Medicine = Schemas['MedicineOut'];
export type MedicineOnList = Schemas['MedicineOnList'];
export type DocumentBrief = Schemas['DocumentBrief'];
export type VisitSummary = Schemas['VisitSummary'];

export const clinicKeys = {
  today: ['doctor', 'today'] as const,
  schedule: (start: string) => ['doctor', 'schedule', start] as const,
  patients: (q: string) => ['doctor', 'patients', q] as const,
  chart: (id: string) => ['doctor', 'chart', id] as const,
  encounter: (id: string) => ['doctor', 'encounter', id] as const,
  labTests: ['doctor', 'lab-tests'] as const,
  medicines: (q: string) => ['pharmacy', q] as const,
  doctorAll: ['doctor'] as const,
};

export const recordKeys = {
  all: ['records'] as const,
  medicines: ['records', 'medicines'] as const,
  prescriptions: ['records', 'prescriptions'] as const,
  labs: ['records', 'labs'] as const,
  reports: ['records', 'reports'] as const,
  summary: (appointmentId: string) => ['records', 'summary', appointmentId] as const,
};

function unwrap<T>({ data, error }: { data?: T; error?: unknown }): T {
  if (data === undefined) throw new Error(errorMessage(error));
  return data;
}

/** Catalogue photos are served by the API without sign-in; paths come back relative. */
export function absoluteUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  return path.startsWith('http') ? path : `${apiBaseUrl}${path}`;
}

/* --- Doctor ------------------------------------------------------------------------------ */

export function useDoctorToday() {
  return useQuery({
    queryKey: clinicKeys.today,
    queryFn: async () => unwrap(await api.GET('/doctor/today')),
    refetchInterval: 60_000,
  });
}

export function useDoctorSchedule(start: string) {
  return useQuery({
    queryKey: clinicKeys.schedule(start),
    queryFn: async () => unwrap(await api.GET('/doctor/schedule', { params: { query: { start, days: 7 } } })),
    placeholderData: keepPreviousData,
  });
}

export function useMyPatients(q: string) {
  return useQuery({
    queryKey: clinicKeys.patients(q),
    queryFn: async () => unwrap(await api.GET('/doctor/patients', { params: { query: q ? { q } : {} } })),
    placeholderData: keepPreviousData,
  });
}

export function usePatientChart(id: string) {
  return useQuery({
    queryKey: clinicKeys.chart(id),
    queryFn: async () =>
      unwrap(await api.GET('/doctor/patients/{patient_id}', { params: { path: { patient_id: id } } })),
  });
}

export function useEncounter(id: string) {
  return useQuery({
    queryKey: clinicKeys.encounter(id),
    queryFn: async () =>
      unwrap(await api.GET('/doctor/encounters/{encounter_id}', { params: { path: { encounter_id: id } } })),
  });
}

export function useLabTests() {
  return useQuery({
    queryKey: clinicKeys.labTests,
    queryFn: async () => unwrap(await api.GET('/doctor/lab-tests')),
    staleTime: Infinity,
  });
}

export function useMedicineSearch(q: string) {
  return useQuery({
    queryKey: clinicKeys.medicines(q),
    queryFn: async () => unwrap(await api.GET('/pharmacy/medicines', { params: { query: q ? { q } : {} } })),
    placeholderData: keepPreviousData,
    staleTime: 5 * 60_000,
  });
}

/** Every change to a visit refreshes the visit itself plus the queue and charts behind it. */
function useEncounterUpdated() {
  const queryClient = useQueryClient();
  return (encounter: Encounter) => {
    queryClient.setQueryData(clinicKeys.encounter(encounter.id), encounter);
    void queryClient.invalidateQueries({ queryKey: clinicKeys.doctorAll, refetchType: 'none' });
    void queryClient.invalidateQueries({ queryKey: clinicKeys.today });
  };
}

export function useStartVisit() {
  const updated = useEncounterUpdated();
  return useMutation({
    mutationFn: async (appointmentId: string) =>
      unwrap(
        await api.POST('/doctor/appointments/{appointment_id}/start', {
          params: { path: { appointment_id: appointmentId } },
        }),
      ),
    onSuccess: updated,
  });
}

export function useSaveNotes(encounterId: string) {
  const updated = useEncounterUpdated();
  return useMutation({
    mutationFn: async (body: Schemas['EncounterNotesIn']) =>
      unwrap(
        await api.PATCH('/doctor/encounters/{encounter_id}', {
          params: { path: { encounter_id: encounterId } },
          body,
        }),
      ),
    onSuccess: updated,
  });
}

export function useRecordVitals(encounterId: string) {
  const updated = useEncounterUpdated();
  return useMutation({
    mutationFn: async (body: VitalsIn) =>
      unwrap(
        await api.POST('/doctor/encounters/{encounter_id}/vitals', {
          params: { path: { encounter_id: encounterId } },
          body,
        }),
      ),
    onSuccess: updated,
  });
}

export function useSignPrescription(encounterId: string) {
  const updated = useEncounterUpdated();
  return useMutation({
    mutationFn: async (body: Schemas['PrescriptionIn']) =>
      unwrap(
        await api.POST('/doctor/encounters/{encounter_id}/prescriptions', {
          params: { path: { encounter_id: encounterId } },
          body,
        }),
      ),
    onSuccess: updated,
  });
}

export function useOrderLabs(encounterId: string) {
  const updated = useEncounterUpdated();
  return useMutation({
    mutationFn: async (body: Schemas['LabOrderIn']) =>
      unwrap(
        await api.POST('/doctor/encounters/{encounter_id}/lab-orders', {
          params: { path: { encounter_id: encounterId } },
          body,
        }),
      ),
    onSuccess: updated,
  });
}

export function useCancelLab(encounterId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (orderId: string) => {
      const { error, response } = await api.POST('/doctor/lab-orders/{order_id}/cancel', {
        params: { path: { order_id: orderId } },
      });
      if (!response.ok) throw new Error(errorMessage(error));
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: clinicKeys.encounter(encounterId) }),
  });
}

export function useFinishVisit(encounterId: string) {
  const updated = useEncounterUpdated();
  return useMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/doctor/encounters/{encounter_id}/finish', {
          params: { path: { encounter_id: encounterId } },
        }),
      ),
    onSuccess: updated,
  });
}

export function useRecordResult() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ orderId, value, comment }: { orderId: string; value: number; comment?: string | null }) =>
      unwrap(
        await api.POST('/doctor/lab-orders/{order_id}/result', {
          params: { path: { order_id: orderId } },
          body: { value, comment: comment ?? null },
        }),
      ),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: clinicKeys.doctorAll }),
  });
}

export function useMarkResultSeen() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (resultId: string) => {
      const { error, response } = await api.POST('/doctor/lab-results/{result_id}/review', {
        params: { path: { result_id: resultId } },
      });
      if (!response.ok) throw new Error(errorMessage(error));
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: clinicKeys.doctorAll }),
  });
}

/** Opens a document through a short-lived link (viewers can't send the sign-in header). */
export async function documentUrl(documentId: string): Promise<string> {
  const link = unwrap(
    await api.POST('/documents/{document_id}/link', { params: { path: { document_id: documentId } } }),
  );
  return absoluteUrl(link.url)!;
}

/* --- Patient ----------------------------------------------------------------------------- */

export function useMyMedicines() {
  return useQuery({
    queryKey: recordKeys.medicines,
    queryFn: async () => unwrap(await api.GET('/patient/medicines')),
  });
}

export function useMyPrescriptions() {
  return useQuery({
    queryKey: recordKeys.prescriptions,
    queryFn: async () => unwrap(await api.GET('/patient/prescriptions')),
  });
}

export function useMyLabs() {
  return useQuery({
    queryKey: recordKeys.labs,
    queryFn: async () => unwrap(await api.GET('/patient/labs')),
  });
}

export function useMyReports() {
  return useQuery({
    queryKey: recordKeys.reports,
    queryFn: async () => unwrap(await api.GET('/patient/reports')),
  });
}

export function useVisitSummary(appointmentId: string, enabled: boolean) {
  return useQuery({
    queryKey: recordKeys.summary(appointmentId),
    enabled,
    queryFn: async () =>
      unwrap(
        await api.GET('/patient/visits/{appointment_id}/summary', {
          params: { path: { appointment_id: appointmentId } },
        }),
      ),
  });
}
