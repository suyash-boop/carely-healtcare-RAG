import { useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icons/icon';
import { PILL_TAB_BAR_SPACE } from '@/components/navigation/pill-tab-bar';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { MeshBackground } from '@/components/ui/mesh-background';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Text } from '@/components/ui/text';
import { useEvalSets, useStartEval, type EvalRun, type EvalSet } from '@/features/knowledge/api';
import { EmptyNote, ErrorNote } from '@/features/visits/components';
import { colors, fonts, shadows } from '@/theme/tokens';

type Metric = { hit_at_1: number; hit_at_k: number; mrr: number };

const METHODS = [
  { key: 'vector', label: 'By meaning only' },
  { key: 'keyword', label: 'By words only' },
  { key: 'hybrid', label: 'Both, fused' },
  { key: 'reranked', label: 'Fused and reranked' },
] as const;

const pct = (x: number | undefined) => `${Math.round((x ?? 0) * 100)}%`;

export default function SearchQuality() {
  const insets = useSafeAreaInsets();
  const sets = useEvalSets();
  return (
    <View style={{ flex: 1 }}>
      <MeshBackground variant="clinic" />
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={sets.isRefetching} onRefresh={() => void sets.refetch()} />}
        contentContainerStyle={{
          paddingTop: insets.top + 18,
          paddingBottom: insets.bottom + PILL_TAB_BAR_SPACE,
          paddingHorizontal: 18,
          gap: 16,
        }}
      >
        <View style={{ gap: 4 }}>
          <Text variant="title" accessibilityRole="header">
            Search quality
          </Text>
          <Text variant="body" color={colors.muted}>
            Test questions with known answers. Each run checks where the document that answers each question ranks.
          </Text>
        </View>
        {sets.isPending ? (
          <ActivityIndicator color={colors.blue} style={{ marginTop: 40 }} />
        ) : sets.isError ? (
          <EmptyNote title="Couldn't load evaluations" body={sets.error.message} />
        ) : sets.data.length === 0 ? (
          <EmptyNote title="No test questions yet" body="Run the seed command to load the sample evaluation sets." />
        ) : (
          sets.data.map((s) => <SetCard key={s.id} set={s} />)
        )}
      </ScrollView>
    </View>
  );
}

function SetCard({ set: s }: { set: EvalSet }) {
  const start = useStartEval();
  const run = s.latest_run;
  const busy = run != null && (run.status === 'queued' || run.status === 'running');
  const done = run?.status === 'done';
  const m = (done ? run.metrics : {}) as Record<string, Metric>;
  const prev = (s.previous_run?.status === 'done' ? s.previous_run.metrics : null) as Record<string, Metric> | null;
  const headline = m.reranked ?? m.hybrid;
  const delta = headline && prev?.reranked ? Math.round((headline.hit_at_k - prev.reranked.hit_at_k) * 100) : null;

  return (
    <View style={[{ backgroundColor: '#FFFFFF', borderRadius: 26, padding: 16, gap: 16 }, shadows.soft]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Text variant="subheading">{s.name}</Text>
          <Text variant="caption">
            {s.questions} questions{run?.finished_at ? `, last run ${new Date(run.finished_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })}` : ''}
          </Text>
        </View>
        {busy ? <Chip label={run.status === 'queued' ? 'Waiting' : 'Running'} tone="week" dot /> : null}
        {run?.status === 'failed' ? <Chip label="Failed" tone="urgent" /> : null}
      </View>

      {done && headline ? (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }} accessible accessibilityLabel={`${pct(headline.hit_at_k)} of answers found in the top ${run.k}`}>
            <Text variant="bigNumber">{pct(headline.hit_at_k)}</Text>
            <View style={{ flex: 1, paddingBottom: 6 }}>
              <Text variant="label" color={colors['ink-soft']}>
                of answers in the top {run.k}
              </Text>
              <Text variant="caption">
                {pct(headline.hit_at_1)} ranked first
                {delta != null && delta !== 0 ? `, ${delta > 0 ? 'up' : 'down'} ${Math.abs(delta)} points since the last run` : ''}
              </Text>
            </View>
          </View>
          <MethodBars metrics={m} k={run.k} />
          <Text variant="caption" color={colors.subtle}>
            {[run.embedding_model ? `Embeddings: ${run.embedding_model}` : null, run.rerank_model ? `reranker: ${run.rerank_model}` : 'no reranker'].filter(Boolean).join(', ')}
          </Text>
          <Misses run={run} />
        </>
      ) : busy ? (
        <Text variant="label" color={colors.muted}>
          Searching each question. With Voyage’s free rate limit (3 requests a minute) this takes several minutes.
        </Text>
      ) : run?.status === 'failed' ? (
        <ErrorNote message={run.error} />
      ) : (
        <Text variant="label" color={colors.muted}>
          Not run yet.
        </Text>
      )}

      <ErrorNote message={start.error?.message} />
      {busy ? null : (
        <Button
          title={run ? 'Run again' : 'Run evaluation'}
          variant={done ? 'secondary' : 'primary'}
          size="md"
          loading={start.isPending}
          onPress={() => start.mutate(s.id)}
        />
      )}
    </View>
  );
}

/**
 * One measure (answers in the top k) for each way of searching, as horizontal bars on a
 * shared 0 to 100% scale. One series, so one colour and no legend; values are labelled.
 */
function MethodBars({ metrics, k }: { metrics: Record<string, Metric>; k: number }) {
  return (
    <View style={{ gap: 10 }} accessibilityLabel={`Answers in the top ${k}, by search method`}>
      <Text variant="label" color={colors['ink-soft']}>
        Answers in the top {k}, by search method
      </Text>
      {METHODS.map((meth) => {
        const v = metrics[meth.key];
        if (!v) return null;
        const final = meth.key === 'reranked';
        return (
          <View key={meth.key} style={{ gap: 4 }} accessible accessibilityLabel={`${meth.label}: ${pct(v.hit_at_k)} in the top ${k}, ${pct(v.hit_at_1)} first`}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text variant="caption" color={colors.ink} style={final ? { fontFamily: fonts.semibold } : undefined}>
                {meth.label}
                {final ? ' (what the assistant uses)' : ''}
              </Text>
              <Text variant="caption" color={colors.ink} style={{ fontFamily: fonts.semibold }}>
                {pct(v.hit_at_k)}
              </Text>
            </View>
            <View style={{ height: 10, borderRadius: 4, backgroundColor: '#EEF1F5' }}>
              <View
                style={{
                  width: `${Math.max(1.5, v.hit_at_k * 100)}%`,
                  height: 10,
                  borderRadius: 4,
                  backgroundColor: colors.blue,
                  opacity: final ? 1 : 0.55,
                }}
              />
            </View>
          </View>
        );
      })}
    </View>
  );
}

/** Questions where the right document didn't come first. */
function Misses({ run }: { run: EvalRun }) {
  const [open, setOpen] = useState(false);
  const misses = (run.results as { question: string; expected: string; top: string | null; ranks: Record<string, number | null> }[]).filter(
    (r) => r.ranks.reranked !== 1,
  );
  if (!misses.length) {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon name="check" size={16} color={colors['mint-deep']} strokeWidth={2.4} />
        <Text variant="label" color={colors['mint-deep']}>
          Every question’s answer came first.
        </Text>
      </View>
    );
  }
  return (
    <View style={{ gap: 10 }}>
      <PressableScale
        onPress={() => setOpen(!open)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
      >
        <Text variant="label" color={colors['blue-deep']} style={{ fontFamily: fonts.semibold, flex: 1 }}>
          {misses.length} {misses.length === 1 ? 'question' : 'questions'} where the answer wasn’t first
        </Text>
        <Icon name="chevronRight" size={16} color={colors['blue-deep']} />
      </PressableScale>
      {open
        ? misses.map((r) => (
            <View key={r.question} style={{ backgroundColor: '#F5F7FB', borderRadius: 16, padding: 12, gap: 4 }}>
              <Text variant="label" color={colors.ink}>
                “{r.question}”
              </Text>
              <Text variant="caption">
                Answer in {r.expected}: {r.ranks.reranked ? `ranked ${r.ranks.reranked}` : 'not found'}.
              </Text>
              {r.top && r.top !== r.expected ? <Text variant="caption">Came first: {r.top}</Text> : null}
            </View>
          ))
        : null}
    </View>
  );
}
