import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { api, errorMessage, type Schemas } from '@/lib/api/client';

export type DoctorReview = Schemas['DoctorReviewOut'];
export type ReviewStatus = 'pending' | 'approved' | 'rejected';

export const doctorReviewKeys = {
  all: ['admin', 'doctors'] as const,
  list: (status: ReviewStatus) => ['admin', 'doctors', status] as const,
};

function unwrap<T>({ data, error }: { data?: T; error?: unknown }): T {
  if (data === undefined) throw new Error(errorMessage(error));
  return data;
}

/** Doctors in one review state: waiting (oldest first), approved or rejected (newest first). */
export function useDoctorsForReview(status: ReviewStatus) {
  return useQuery({
    queryKey: doctorReviewKeys.list(status),
    queryFn: async () => unwrap(await api.GET('/admin/doctors', { params: { query: { status } } })),
  });
}

export function useApproveDoctor() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) =>
      unwrap(await api.POST('/admin/doctors/{practitioner_id}/approve', { params: { path: { practitioner_id: id } } })),
    onSuccess: () => qc.invalidateQueries({ queryKey: doctorReviewKeys.all }),
  });
}

export function useRejectDoctor() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, reason }: { id: string; reason: string }) =>
      unwrap(
        await api.POST('/admin/doctors/{practitioner_id}/reject', {
          params: { path: { practitioner_id: id } },
          body: { reason },
        }),
      ),
    onSuccess: () => qc.invalidateQueries({ queryKey: doctorReviewKeys.all }),
  });
}

/** "general_medicine" -> "General medicine". */
export function humanize(slug: string | null | undefined): string {
  if (!slug) return '';
  const words = slug.replace(/[_-]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const CONSULTATION_LABELS: Record<string, string> = { in_person: 'In person', video: 'Video', phone: 'Phone' };

export function consultationLabel(type: string): string {
  return CONSULTATION_LABELS[type] ?? humanize(type);
}

/** "today", "yesterday", "3 days ago", or a date for anything older than two weeks. */
export function whenLabel(iso: string | null | undefined, now = new Date()): string {
  if (!iso) return '';
  const then = new Date(iso);
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOf(now) - startOf(then)) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 14) return `${days} days ago`;
  return then.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}
