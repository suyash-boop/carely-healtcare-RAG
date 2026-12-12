import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, errorMessage, type Schemas } from '@/lib/api/client';

export type Appointment = Schemas['AppointmentOut'];
export type DoctorCard = Schemas['DoctorCard'];
export type DaySlots = Schemas['DaySlots'];
export type Slot = Schemas['Slot'];
export type ConsultationType = Appointment['consultation_type'];
export type PatientHome = Schemas['HomeOut'];

export const visitKeys = {
  all: ['visits'] as const,
  list: (scope: 'upcoming' | 'past') => ['visits', 'list', scope] as const,
  one: (id: string) => ['visits', 'one', id] as const,
  doctors: ['doctors'] as const,
  doctor: (id: string) => ['doctors', id] as const,
  slots: (id: string) => ['doctors', id, 'slots'] as const,
  home: ['patient-home'] as const,
};

/** Throws the API's readable message so screens can show it. */
function unwrap<T>({ data, error }: { data?: T; error?: unknown }): T {
  if (data === undefined) throw new Error(errorMessage(error));
  return data;
}

export function useAppointments(scope: 'upcoming' | 'past') {
  return useQuery({
    queryKey: visitKeys.list(scope),
    queryFn: async () => unwrap(await api.GET('/appointments', { params: { query: { scope } } })),
  });
}

export function useAppointment(id: string) {
  return useQuery({
    queryKey: visitKeys.one(id),
    queryFn: async () =>
      unwrap(await api.GET('/appointments/{appointment_id}', { params: { path: { appointment_id: id } } })),
  });
}

export function useDoctors() {
  return useQuery({
    queryKey: visitKeys.doctors,
    queryFn: async () => unwrap(await api.GET('/doctors')),
    staleTime: 60_000,
  });
}

export function useDoctor(id: string) {
  return useQuery({
    queryKey: visitKeys.doctor(id),
    // Same freshness as the doctor list it's opened from; free times come from useSlots.
    staleTime: 60_000,
    queryFn: async () => unwrap(await api.GET('/doctors/{doctor_id}', { params: { path: { doctor_id: id } } })),
  });
}

export function useSlots(doctorId: string) {
  return useQuery({
    queryKey: visitKeys.slots(doctorId),
    queryFn: async () =>
      unwrap(
        await api.GET('/doctors/{doctor_id}/slots', {
          params: { path: { doctor_id: doctorId }, query: { days: 14 } },
        }),
      ),
    // Times get taken by other people; refresh whenever the screen comes back.
    staleTime: 0,
  });
}

export function usePatientHome(enabled = true) {
  return useQuery({
    queryKey: visitKeys.home,
    enabled,
    queryFn: async () => unwrap(await api.GET('/patient/home')),
  });
}

/** After any change, everything that shows visits or free times is out of date. */
function useRefreshVisits() {
  const queryClient = useQueryClient();
  return (appointment: Appointment) => {
    queryClient.setQueryData(visitKeys.one(appointment.id), appointment);
    void queryClient.invalidateQueries({ queryKey: visitKeys.all });
    void queryClient.invalidateQueries({ queryKey: visitKeys.doctors });
    void queryClient.invalidateQueries({ queryKey: visitKeys.home });
  };
}

export function useBook() {
  const refresh = useRefreshVisits();
  return useMutation({
    mutationFn: async (body: Schemas['BookIn']) => unwrap(await api.POST('/appointments', { body })),
    onSuccess: refresh,
  });
}

export function useReschedule(id: string) {
  const refresh = useRefreshVisits();
  return useMutation({
    mutationFn: async (startsAt: string) =>
      unwrap(
        await api.POST('/appointments/{appointment_id}/reschedule', {
          params: { path: { appointment_id: id } },
          body: { starts_at: startsAt },
        }),
      ),
    onSuccess: refresh,
  });
}

export function useCancel(id: string) {
  const refresh = useRefreshVisits();
  return useMutation({
    mutationFn: async (reason: string | null) =>
      unwrap(
        await api.POST('/appointments/{appointment_id}/cancel', {
          params: { path: { appointment_id: id } },
          body: { reason },
        }),
      ),
    onSuccess: refresh,
  });
}
