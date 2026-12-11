import { router } from 'expo-router';
import { ActivityIndicator, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/icons/icon';
import { PILL_TAB_BAR_SPACE } from '@/components/navigation/pill-tab-bar';
import { Chip } from '@/components/ui/chip';
import { MeshBackground } from '@/components/ui/mesh-background';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Text } from '@/components/ui/text';
import { useOverview, type Collection, type KnowledgeOverview } from '@/features/knowledge/api';
import { EmptyNote } from '@/features/visits/components';
import { colors, fonts, shadows } from '@/theme/tokens';

const LOOK: Record<string, { icon: IconName; tint: string; ink: string }> = {
  hospital: { icon: 'location', tint: '#E3F0FF', ink: colors['blue-deep'] },
  drugs: { icon: 'pill', tint: '#FFEDE3', ink: '#A6461A' },
  guidelines: { icon: 'stethoscope', tint: colors['mint-soft'], ink: colors['mint-deep'] },
  patient_docs: { icon: 'document', tint: '#F1F3F7', ink: colors['ink-soft'] },
};

export default function KnowledgeLibrary() {
  const insets = useSafeAreaInsets();
  const overview = useOverview();

  return (
    <View style={{ flex: 1 }}>
      <MeshBackground variant="clinic" />
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={overview.isRefetching} onRefresh={() => void overview.refetch()} />}
        contentContainerStyle={{
          paddingTop: insets.top + 18,
          paddingBottom: insets.bottom + PILL_TAB_BAR_SPACE,
          paddingHorizontal: 18,
          gap: 16,
        }}
      >
        <View style={{ gap: 4 }}>
          <Text variant="title" accessibilityRole="header">
            Knowledge base
          </Text>
          <Text variant="body" color={colors.muted}>
            What the care assistant can look things up in, with sources.
          </Text>
        </View>

        {overview.isPending ? (
          <ActivityIndicator color={colors.blue} style={{ marginTop: 40 }} />
        ) : overview.isError ? (
          <EmptyNote title="Couldn't load the knowledge base" body={overview.error.message} />
        ) : (
          <>
            <ModelBanner data={overview.data} />
            {overview.data.collections.map((c) => (
              <CollectionCard key={c.id} c={c} />
            ))}
          </>
        )}
      </ScrollView>
    </View>
  );
}

function ModelBanner({ data }: { data: KnowledgeOverview }) {
  const ok = data.voyage_configured;
  return (
    <View
      style={{
        flexDirection: 'row',
        gap: 12,
        alignItems: 'center',
        padding: 14,
        borderRadius: 20,
        backgroundColor: ok ? 'rgba(229,246,238,0.9)' : colors['today-soft'],
      }}
    >
      <Icon name={ok ? 'check' : 'alert'} size={18} color={ok ? colors['mint-deep'] : colors.today} strokeWidth={2.2} />
      <Text variant="label" color={ok ? colors['mint-deep'] : colors.today} style={{ flex: 1 }}>
        {ok
          ? `Searching with ${data.embedding_model} embeddings, reranked by ${data.rerank_model}.`
          : 'No Voyage key: an offline stand-in embedder is in use, so search quality isn’t meaningful. Add VOYAGE_API_KEY to .env.'}
      </Text>
    </View>
  );
}

function statusLine(c: Collection): { label: string; tone: 'verified' | 'week' | 'urgent' | 'neutral' } {
  const busy = (c.by_status.queued ?? 0) + (c.by_status.processing ?? 0);
  const failed = (c.by_status.failed ?? 0) + (c.by_status.unsupported ?? 0);
  if (busy) return { label: `${busy} being processed`, tone: 'week' };
  if (failed) return { label: `${failed} couldn’t be read`, tone: 'urgent' };
  if (!c.documents) return { label: 'Empty', tone: 'neutral' };
  return { label: 'All searchable', tone: 'verified' };
}

function CollectionCard({ c }: { c: Collection }) {
  const look = LOOK[c.slug] ?? LOOK.patient_docs!;
  const status = statusLine(c);
  const isPrivate = c.visibility !== 'everyone';
  const body = (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: 46, height: 46, borderRadius: 16, backgroundColor: look.tint, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={look.icon} size={22} color={look.ink} />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="subheading">{c.name}</Text>
          <Text variant="caption" numberOfLines={2}>
            {c.description}
          </Text>
        </View>
        {isPrivate ? null : <Icon name="chevronRight" size={18} color={colors.subtle} />}
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Figure value={c.documents} label={c.documents === 1 ? 'document' : 'documents'} />
        <Figure value={c.chunks} label={c.chunks === 1 ? 'passage' : 'passages'} />
        <Figure value={c.tokens >= 1000 ? `${(c.tokens / 1000).toFixed(1)}k` : c.tokens} label="tokens" />
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        <Chip label={status.label} tone={status.tone} dot={status.tone === 'week'} check={status.tone === 'verified'} />
        {c.needs_reembedding ? <Chip label={`${c.needs_reembedding} need re-embedding`} tone="today" /> : null}
        {isPrivate ? <Chip label="Private to patients and their doctors" tone="neutral" /> : null}
      </View>
    </>
  );
  const style = [{ backgroundColor: '#FFFFFF', borderRadius: 26, padding: 16, gap: 14 }, shadows.soft];
  if (isPrivate) {
    return (
      <View style={style} accessible accessibilityLabel={`${c.name}: ${c.documents} documents. Private: contents aren’t shown to admins.`}>
        {body}
      </View>
    );
  }
  return (
    <PressableScale
      onPress={() => router.push({ pathname: '/kb/[slug]', params: { slug: c.slug } })}
      accessibilityRole="button"
      accessibilityLabel={`${c.name}: ${c.documents} documents, ${status.label}`}
      style={style}
    >
      {body}
    </PressableScale>
  );
}

function Figure({ value, label }: { value: number | string; label: string }) {
  return (
    <View style={{ flex: 1, backgroundColor: '#F3F6FB', borderRadius: 16, paddingVertical: 10, paddingHorizontal: 12 }}>
      <Text variant="subheading" style={{ fontFamily: fonts.semibold }}>
        {value}
      </Text>
      <Text variant="caption">{label}</Text>
    </View>
  );
}
