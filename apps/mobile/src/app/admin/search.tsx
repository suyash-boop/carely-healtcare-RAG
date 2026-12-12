import { useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icons/icon';
import { PILL_TAB_BAR_SPACE } from '@/components/navigation/pill-tab-bar';
import { Chip } from '@/components/ui/chip';
import { IconButton } from '@/components/ui/icon-button';
import { MeshBackground } from '@/components/ui/mesh-background';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { Switch } from '@/components/ui/toggle-card';
import { COLLECTION_LABEL, useKnowledgeSearch, type SearchHit } from '@/features/knowledge/api';
import { ErrorNote } from '@/features/visits/components';
import { colors, fonts, shadows } from '@/theme/tokens';

const FILTERS = [
  { value: 'all', label: 'Everything' },
  { value: 'hospital', label: 'Hospital' },
  { value: 'drugs', label: 'Medicines' },
  { value: 'guidelines', label: 'Guidelines' },
] as const;

const EXAMPLES = [
  'Can I eat before my cholesterol test?',
  'My BP tablet makes my ankles swell',
  'Face drooping and slurred speech',
  'How long does an insulin pen last once opened?',
];

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}

export default function SearchPlayground() {
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['value']>('all');
  const [rerank, setRerank] = useState(true);
  const search = useKnowledgeSearch();

  const run = (q = query, f = filter, r = rerank) => {
    const text = q.trim();
    if (text.length < 2) return;
    search.mutate({ query: text, k: 5, rerank: r, collections: f === 'all' ? ['hospital', 'drugs', 'guidelines'] : [f] });
  };

  const out = search.data;
  const timings = out?.timings_ms ?? {};

  return (
    <View style={{ flex: 1 }}>
      <MeshBackground variant="clinic" />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingTop: insets.top + 18,
          paddingBottom: insets.bottom + PILL_TAB_BAR_SPACE,
          paddingHorizontal: 18,
          gap: 14,
        }}
      >
        <View style={{ gap: 4 }}>
          <Text variant="title" accessibilityRole="header">
            Try a search
          </Text>
          <Text variant="body" color={colors.muted}>
            See which passages the assistant would read for a question, and why.
          </Text>
        </View>

        <TextField
          label="Question"
          placeholder="Ask the way a patient would"
          value={query}
          onChangeText={setQuery}
          returnKeyType="search"
          onSubmitEditing={() => run()}
          leading={<Icon name="search" size={18} color={colors.subtle} />}
          trailing={
            <IconButton icon="send" label="Search" variant="dark" size={38} iconSize={16} onPress={() => run()} />
          }
        />

        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {FILTERS.map((f) => (
            <Chip
              key={f.value}
              label={f.label}
              size="md"
              tone={filter === f.value ? 'week' : 'glass'}
              check={filter === f.value}
              selected={filter === f.value}
              onPress={() => {
                setFilter(f.value);
                if (out) run(query, f.value);
              }}
            />
          ))}
        </View>

        <PressableScale
          onPress={() => {
            setRerank(!rerank);
            if (out) run(query, filter, !rerank);
          }}
          accessibilityRole="switch"
          accessibilityState={{ checked: rerank }}
          accessibilityLabel="Rerank results"
          style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.8)' }}
        >
          <View style={{ flex: 1 }}>
            <Text variant="label" color={colors.ink} style={{ fontFamily: fonts.semibold }}>
              Rerank results
            </Text>
            <Text variant="caption">A second model reorders the top 20 by how well each answers the question.</Text>
          </View>
          <Switch on={rerank} />
        </PressableScale>

        {!out && !search.isPending ? (
          <View style={{ gap: 8 }}>
            <Text variant="label" color={colors.subtle}>
              Try one of these
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {EXAMPLES.map((e) => (
                <Chip
                  key={e}
                  label={e}
                  tone="neutral"
                  size="md"
                  onPress={() => {
                    setQuery(e);
                    run(e);
                  }}
                />
              ))}
            </View>
          </View>
        ) : null}

        <ErrorNote message={search.error?.message} />
        {search.isPending ? <ActivityIndicator color={colors.blue} style={{ marginTop: 16 }} /> : null}

        {out && !search.isPending ? (
          <View style={{ gap: 12 }}>
            <Text variant="caption" color={colors.subtle}>
              {[
                timings.embed != null ? `Question embedded in ${timings.embed} ms` : null,
                `searched in ${(timings.vector ?? 0) + (timings.keyword ?? 0)} ms`,
                out.reranked ? `reranked in ${timings.rerank ?? 0} ms` : rerank ? 'reranker unavailable, showing fused order' : 'not reranked',
              ]
                .filter(Boolean)
                .join(', ')}
            </Text>
            {out.hits.length === 0 ? (
              <Text variant="body" color={colors.muted}>
                Nothing matched. Try other words, or a different collection.
              </Text>
            ) : (
              out.hits.map((h) => <Hit key={h.chunk_id} hit={h} query={out.query} />)
            )}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

/** Splits text so words from the question can be set in bold. */
function highlight(text: string, query: string) {
  const words = new Set(
    query
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 2),
  );
  return text.split(/(\s+)/).map((part, i) => {
    const bare = part.toLowerCase().replace(/[^a-z0-9]/g, '');
    const hit = [...words].some((w) => bare.startsWith(w));
    return (
      <Text key={i} variant="label" color={hit ? colors.ink : colors['ink-soft']} style={hit ? { fontFamily: fonts.semibold } : undefined}>
        {part}
      </Text>
    );
  });
}

function Hit({ hit: h, query }: { hit: SearchHit; query: string }) {
  const [more, setMore] = useState(false);
  const found = [
    h.vector_rank ? `by meaning ${ordinal(h.vector_rank)}` : null,
    h.keyword_rank ? `by words ${ordinal(h.keyword_rank)}` : null,
  ]
    .filter(Boolean)
    .join(', ');
  // The reranker's score runs from 0 to 1. It ranks passages; it isn't a probability.
  const pct = h.rerank_score != null ? Math.round(h.rerank_score * 100) : null;
  const score = h.rerank_score != null ? h.rerank_score.toFixed(2) : null;
  return (
    <View style={[{ backgroundColor: '#FFFFFF', borderRadius: 22, padding: 14, gap: 10 }, shadows.soft]}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
        <View
          style={{
            width: 30,
            height: 30,
            borderRadius: 10,
            backgroundColor: h.rank === 1 ? colors.ink : '#F2F4F7',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text variant="label" color={h.rank === 1 ? '#FFFFFF' : colors.ink} style={{ fontFamily: fonts.semibold }}>
            {h.rank}
          </Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyMedium" style={{ fontFamily: fonts.semibold }}>
            {h.document_title}
          </Text>
          {h.heading_path ? <Text variant="caption">{h.heading_path}</Text> : null}
        </View>
        <Chip label={COLLECTION_LABEL[h.collection] ?? h.collection} tone="neutral" />
      </View>

      <PressableScale onPress={() => setMore(!more)} accessibilityRole="button" accessibilityLabel={more ? 'Show less' : 'Show the whole passage'}>
        <Text variant="label" numberOfLines={more ? undefined : 4}>
          {highlight(h.text, query)}
        </Text>
      </PressableScale>

      <View style={{ gap: 6 }}>
        {pct != null ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }} accessible accessibilityLabel={`Relevance score ${score}`}>
            <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: '#EEF1F5', overflow: 'hidden' }}>
              <View style={{ width: `${pct}%`, height: 6, borderRadius: 3, backgroundColor: colors.blue }} />
            </View>
            <Text variant="caption" color={colors.ink} numberOfLines={1} style={{ flexShrink: 0 }}>
              Relevance {score}
            </Text>
          </View>
        ) : null}
        <Text variant="caption" color={colors.subtle}>
          {found ? `Found ${found}` : 'Found by fusion'}
          {h.page ? `, page ${h.page}` : ''}
        </Text>
      </View>
    </View>
  );
}
