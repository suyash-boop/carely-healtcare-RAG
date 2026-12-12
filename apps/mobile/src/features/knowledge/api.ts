import * as DocumentPicker from 'expo-document-picker';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Platform } from 'react-native';

import { api, errorMessage, type Schemas } from '@/lib/api/client';
import { deviceFile } from '@/lib/api/device-file';

export type KnowledgeOverview = Schemas['KnowledgeOverview'];
export type Collection = Schemas['CollectionOut'];
export type KnowledgeDocument = Schemas['KnowledgeDocumentOut'];
export type SearchOut = Schemas['SearchOut'];
export type SearchHit = Schemas['SearchHit'];
export type EvalSet = Schemas['EvalSetOut'];
export type EvalRun = Schemas['EvalRunOut'];

export const kbKeys = {
  all: ['kb'] as const,
  overview: ['kb', 'overview'] as const,
  docs: (slug: string) => ['kb', 'docs', slug] as const,
  evals: ['kb', 'evals'] as const,
};

function unwrap<T>({ data, error }: { data?: T; error?: unknown }): T {
  if (data === undefined) throw new Error(errorMessage(error));
  return data;
}

const BUSY = new Set(['queued', 'processing', 'running']);

export function useOverview() {
  return useQuery({
    queryKey: kbKeys.overview,
    queryFn: async () => unwrap(await api.GET('/admin/knowledge')),
    refetchInterval: (q) =>
      q.state.data?.collections.some((c) => (c.by_status.queued ?? 0) + (c.by_status.processing ?? 0) > 0) ? 3000 : false,
  });
}

export function useCollectionDocs(slug: string) {
  return useQuery({
    queryKey: kbKeys.docs(slug),
    queryFn: async () =>
      unwrap(await api.GET('/admin/knowledge/collections/{slug}/documents', { params: { path: { slug } } })),
    // Poll while anything is still being ingested.
    refetchInterval: (q) => (q.state.data?.some((d) => BUSY.has(d.status)) ? 2500 : false),
  });
}

export function useUploadDocument(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<KnowledgeDocument | null> => {
      const picked = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'text/markdown', 'text/plain', 'text/x-markdown', '*/*'],
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (picked.canceled || !picked.assets[0]) return null;
      const asset = picked.assets[0];
      const form = new FormData();
      if (Platform.OS === 'web' && asset.file) {
        form.append('file', asset.file, asset.name);
      } else {
        form.append('file', deviceFile(asset.uri, asset.name, asset.mimeType ?? 'application/octet-stream'));
      }
      return unwrap(
        await api.POST('/admin/knowledge/collections/{slug}/documents', {
          params: { path: { slug } },
          body: form as never,
          bodySerializer: (b) => b as unknown as FormData,
        }),
      );
    },
    onSuccess: () => void qc.invalidateQueries({ queryKey: kbKeys.all }),
  });
}

export function useReingest(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) =>
      unwrap(await api.POST('/admin/knowledge/documents/{document_id}/reingest', { params: { path: { document_id: id } } })),
    onSuccess: () => void qc.invalidateQueries({ queryKey: kbKeys.docs(slug) }),
  });
}

export function useDeleteDocument(slug: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error, response } = await api.DELETE('/admin/knowledge/documents/{document_id}', {
        params: { path: { document_id: id } },
      });
      if (!response.ok) throw new Error(errorMessage(error));
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: kbKeys.docs(slug) });
      void qc.invalidateQueries({ queryKey: kbKeys.overview });
    },
  });
}

export function useKnowledgeSearch() {
  return useMutation({
    mutationFn: async (body: Schemas['SearchIn']) => unwrap(await api.POST('/knowledge/search', { body })),
  });
}

export function useEvalSets() {
  return useQuery({
    queryKey: kbKeys.evals,
    queryFn: async () => unwrap(await api.GET('/admin/knowledge/evaluations')),
    refetchInterval: (q) =>
      q.state.data?.some((s) => (s.latest_run && BUSY.has(s.latest_run.status)) || (s.answer_run && BUSY.has(s.answer_run.status)))
        ? 4000
        : false,
  });
}

export function useStartEval() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (setId: string) =>
      unwrap(await api.POST('/admin/knowledge/evaluations/{set_id}/runs', { params: { path: { set_id: setId } } })),
    onSuccess: () => void qc.invalidateQueries({ queryKey: kbKeys.evals }),
  });
}

export const COLLECTION_LABEL: Record<string, string> = {
  hospital: 'Hospital',
  drugs: 'Medicines',
  guidelines: 'Guidelines',
  patient_docs: 'Patient documents',
};

export function useSafetyCheck() {
  return useQuery({ queryKey: ['assistant', 'safety'], queryFn: async () => unwrap(await api.GET('/admin/assistant/safety')) });
}

export function useSpending() {
  return useQuery({ queryKey: ['assistant', 'spending'], queryFn: async () => unwrap(await api.GET('/admin/assistant/spending')) });
}

export function useStartAnswerEval() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (setId: string) =>
      unwrap(await api.POST('/admin/assistant/evaluations/{set_id}/runs', { params: { path: { set_id: setId } } })),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: kbKeys.evals });
      void qc.invalidateQueries({ queryKey: ['assistant', 'spending'] });
    },
  });
}
