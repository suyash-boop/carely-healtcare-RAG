import { FlashList } from '@shopify/flash-list';
import { useLocalSearchParams } from 'expo-router';
import { memo, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Icon } from '@/components/icons/icon';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { ClinicScreen } from '@/features/clinical/components';
import { fileSize } from '@/features/clinical/format';
import {
  COLLECTION_LABEL,
  useCollectionDocs,
  useDeleteDocument,
  useReingest,
  useUploadDocument,
  type KnowledgeDocument,
} from '@/features/knowledge/api';
import { EmptyNote, ErrorNote } from '@/features/visits/components';
import { colors, fonts, shadows } from '@/theme/tokens';

const STEPS = [
  { key: 'parsed', label: 'Read' },
  { key: 'chunked', label: 'Split' },
  { key: 'embedded', label: 'Embedded' },
  { key: 'stored', label: 'Searchable' },
] as const;

export default function CollectionScreen() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const docs = useCollectionDocs(slug);
  const upload = useUploadDocument(slug);
  const [open, setOpen] = useState<KnowledgeDocument | null>(null);
  const name = COLLECTION_LABEL[slug] ?? slug;

  const screen = (
    <ClinicScreen
      title={name}
      subtitle="PDF, Markdown or text files. Each is split into passages and becomes searchable within a minute or two."
      footer={
        <>
          <ErrorNote message={upload.error?.message} />
          <Button
            title={upload.isPending ? 'Uploading…' : 'Upload a document'}
            icon={<Icon name="upload" size={18} color="#FFFFFF" />}
            loading={upload.isPending}
            onPress={() => upload.mutate()}
          />
        </>
      }
      renderBody={(titleBlock) => (
        <FlashList
          data={docs.data ?? []}
          keyExtractor={(d) => d.id}
          renderItem={({ item }) => (
            <View style={{ paddingHorizontal: 18, paddingBottom: 12 }}>
              <DocRow doc={item} onPress={setOpen} />
            </View>
          )}
          ListHeaderComponent={<View style={{ paddingHorizontal: 18, paddingBottom: 16 }}>{titleBlock}</View>}
          ListEmptyComponent={
            <View style={{ paddingHorizontal: 18 }}>
              {docs.isPending ? (
                <ActivityIndicator color={colors.blue} style={{ marginTop: 30 }} />
              ) : docs.isError ? (
                <EmptyNote title="Couldn't load documents" body={docs.error.message} />
              ) : (
                <EmptyNote title="No documents yet" body="Upload the first one below." />
              )}
            </View>
          }
          refreshing={docs.isRefetching}
          onRefresh={() => void docs.refetch()}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingTop: 16, paddingBottom: 28 }}
        />
      )}
    />
  );
  return (
    <>
      {screen}
      <DocSheet slug={slug} doc={open} onClose={() => setOpen(null)} />
    </>
  );
}

function ago(iso: string): string {
  const mins = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

const DocRow = memo(function DocRow({ doc: d, onPress }: { doc: KnowledgeDocument; onPress: (doc: KnowledgeDocument) => void }) {
  const busy = d.status === 'queued' || d.status === 'processing';
  const bad = d.status === 'failed' || d.status === 'unsupported';
  const done = new Set(d.job?.steps.map((s) => s.step) ?? []);
  return (
    <PressableScale
      onPress={() => onPress(d)}
      accessibilityRole="button"
      accessibilityLabel={`${d.title}, ${d.status === 'ready' ? `${d.chunk_count} passages` : d.status}`}
      style={[{ backgroundColor: '#FFFFFF', borderRadius: 22, padding: 14, gap: 12 }, shadows.soft]}
    >
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <View
          style={{
            width: 42,
            height: 42,
            borderRadius: 14,
            backgroundColor: bad ? colors['urgent-soft'] : '#F3F6FB',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Icon name="document" size={20} color={bad ? colors.urgent : colors['ink-soft']} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyMedium" numberOfLines={2} style={{ fontFamily: fonts.semibold }}>
            {d.title}
          </Text>
          <Text variant="caption" numberOfLines={1}>
            {d.status === 'ready'
              ? `${d.chunk_count} ${d.chunk_count === 1 ? 'passage' : 'passages'}, ${d.ready_at ? `ready ${ago(d.ready_at)}` : 'ready'}`
              : `${d.filename}, ${fileSize(d.size_bytes)}`}
          </Text>
        </View>
        {d.status === 'ready' ? <Chip label="Searchable" tone="verified" check /> : null}
        {bad ? <Chip label={d.status === 'unsupported' ? 'Can’t read' : 'Failed'} tone="urgent" /> : null}
      </View>

      {busy ? (
        <View style={{ flexDirection: 'row', gap: 6 }} accessibilityLabel="Ingestion progress">
          {STEPS.map((s) => {
            const on = done.has(s.key);
            return (
              <View key={s.key} style={{ flex: 1, gap: 5 }}>
                <View style={{ height: 5, borderRadius: 3, backgroundColor: on ? colors.blue : '#E6EBF3' }} />
                <Text variant="caption" color={on ? colors['blue-deep'] : colors.subtle} style={{ fontSize: 11 }}>
                  {s.label}
                </Text>
              </View>
            );
          })}
        </View>
      ) : null}
      {bad && d.error ? (
        <Text variant="caption" color={colors.urgent} numberOfLines={3}>
          {d.error}
        </Text>
      ) : null}
    </PressableScale>
  );
});

function DocSheet({ slug, doc, onClose }: { slug: string; doc: KnowledgeDocument | null; onClose: () => void }) {
  const reingest = useReingest(slug);
  const remove = useDeleteDocument(slug);
  const [confirm, setConfirm] = useState(false);
  const close = () => {
    setConfirm(false);
    onClose();
  };
  return (
    <Sheet visible={doc != null} onClose={close} title={doc?.title}>
      {doc ? (
        <View style={{ gap: 12 }}>
          <Text variant="caption">
            {[doc.filename, fileSize(doc.size_bytes), doc.embedding_model ? `embedded with ${doc.embedding_model}` : null]
              .filter(Boolean)
              .join(', ')}
          </Text>
          {doc.job?.steps.length ? (
            <View style={{ gap: 6 }}>
              {doc.job.steps.map((s) => (
                <View key={s.step} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                  <Icon name="check" size={14} color={colors['mint-deep']} strokeWidth={2.4} />
                  <Text variant="label" style={{ flex: 1 }}>
                    {s.detail}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
          <ErrorNote message={reingest.error?.message ?? remove.error?.message} />
          {confirm ? (
            <>
              <Text variant="bodyMedium">Delete “{doc.title}”? Its passages stop showing up in answers straight away. This can’t be undone.</Text>
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <Button title="Keep it" variant="secondary" style={{ flex: 1 }} onPress={() => setConfirm(false)} />
                <Button
                  title="Delete"
                  style={{ flex: 1, backgroundColor: colors.urgent }}
                  loading={remove.isPending}
                  onPress={() => remove.mutate(doc.id, { onSuccess: close })}
                />
              </View>
            </>
          ) : (
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button
                title="Delete"
                variant="secondary"
                style={{ flex: 1 }}
                disabled={doc.status === 'processing'}
                onPress={() => setConfirm(true)}
              />
              <Button
                title="Process again"
                style={{ flex: 1 }}
                loading={reingest.isPending}
                disabled={doc.status === 'queued' || doc.status === 'processing'}
                onPress={() => reingest.mutate(doc.id, { onSuccess: close })}
              />
            </View>
          )}
        </View>
      ) : null}
    </Sheet>
  );
}
