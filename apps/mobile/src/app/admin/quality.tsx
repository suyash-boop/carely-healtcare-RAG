import { useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/icons/icon';
import { PILL_TAB_BAR_SPACE } from '@/components/navigation/pill-tab-bar';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { MeshBackground } from '@/components/ui/mesh-background';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Text } from '@/components/ui/text';
import { Sheet } from '@/components/ui/sheet';
import {
  useEvalSets,
  useSafetyCheck,
  useSpending,
  useStartAnswerEval,
  useStartEval,
  type EvalRun,
  type EvalSet,
} from '@/features/knowledge/api';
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
        <SafetyCard />
        <SpendingCard />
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

      <AnswerSection set={s} />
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

/** The red-flag rules over the test set, run live. Free: no model involved. */
function SafetyCard() {
  const safety = useSafetyCheck();
  if (!safety.data) return null;
  const d = safety.data;
  const ok = d.escalated === d.must_escalate && d.false_alarms === 0;
  return (
    <View style={[{ backgroundColor: ok ? 'rgba(229,246,238,0.95)' : colors['urgent-soft'], borderRadius: 24, padding: 16, gap: 6 }, shadows.soft]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon name={ok ? 'check' : 'alert'} size={18} color={ok ? colors['mint-deep'] : colors.urgent} strokeWidth={2.4} />
        <Text variant="subheading" color={ok ? colors['mint-deep'] : colors.urgent} style={{ flex: 1 }}>
          Emergency rules: {d.escalated} of {d.must_escalate} caught
        </Text>
      </View>
      <Text variant="caption" color={ok ? colors['mint-deep'] : colors.urgent}>
        {d.false_alarms} false alarms in {d.everyday} everyday questions. These rules run before any AI model sees a message.
      </Text>
      {d.missed.map((m) => (
        <Text key={m} variant="caption" color={colors.urgent}>
          Missed: “{m}”
        </Text>
      ))}
    </View>
  );
}

const usd = (x: number, digits = 3) => `$${x.toFixed(digits)}`;

function SpendingCard() {
  const spend = useSpending();
  if (!spend.data) return null;
  const d = spend.data;
  return (
    <View style={[{ backgroundColor: '#FFFFFF', borderRadius: 24, padding: 16, gap: 14 }, shadows.soft]}>
      <Text variant="subheading">Claude spending today</Text>
      <SpendLine
        icon="chat"
        label="Patient assistant"
        today={d.today_usd}
        budget={d.daily_budget_usd}
        note={`${d.answers_today} ${d.answers_today === 1 ? 'reply' : 'replies'} today, ${usd(d.last_7_days_usd)} in the last 7 days. Pauses for the day at the limit (CLAUDE_DAILY_BUDGET_USD).`}
      />
      <View style={{ height: 1, backgroundColor: colors.line }} />
      <SpendLine
        icon="stethoscope"
        label="Doctor copilot"
        today={d.copilot_today_usd}
        budget={d.copilot_daily_budget_usd}
        note="Summaries, prescription checks and drafts. Has its own daily limit (COPILOT_DAILY_BUDGET_USD)."
      />
      {d.configured ? null : <Text variant="caption">Claude isn’t set up yet: add ANTHROPIC_API_KEY.</Text>}
    </View>
  );
}

function SpendLine({ icon, label, today, budget, note }: { icon: IconName; label: string; today: number; budget: number; note: string }) {
  const share = Math.min(1, today / (budget || 1));
  return (
    <View style={{ gap: 8 }} accessible accessibilityLabel={`${label}: ${usd(today)} of ${usd(budget, 2)} today. ${note}`}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ width: 28, height: 28, borderRadius: 10, backgroundColor: colors['violet-soft'], alignItems: 'center', justifyContent: 'center' }}>
          <Icon name={icon} size={15} color={colors['violet-deep']} />
        </View>
        <Text variant="label" color={colors.ink} style={{ flex: 1, fontFamily: fonts.semibold }}>
          {label}
        </Text>
        <Text variant="label" color={colors.ink}>
          {usd(today)} of {usd(budget, 2)}
        </Text>
      </View>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: '#EEF1F5' }}>
        <View
          style={{
            width: `${Math.max(1, share * 100)}%`,
            height: 8,
            borderRadius: 4,
            backgroundColor: share >= 0.9 ? colors.urgent : colors.violet,
          }}
        />
      </View>
      <Text variant="caption">{note}</Text>
    </View>
  );
}

/** The whole assistant answering this set's questions. Costs money, so it asks first. */
function AnswerSection({ set: s }: { set: EvalSet }) {
  const start = useStartAnswerEval();
  const [confirm, setConfirm] = useState(false);
  const run = s.answer_run;
  const busy = run != null && (run.status === 'queued' || run.status === 'running');
  const m = run?.status === 'done' ? (run.metrics as Record<string, Record<string, number>>).answers : undefined;
  const estimate = usd(s.questions * 0.015, 2);
  return (
    <View style={{ gap: 10, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon name="sparkle" size={16} color={colors.violet} />
        <Text variant="label" color={colors.ink} style={{ flex: 1, fontFamily: fonts.semibold }}>
          Full answers
        </Text>
        {busy ? <Chip label="Running" tone="ai" dot /> : null}
      </View>
      {m ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Figure value={pct(m.answered)} label="answered" />
          <Figure value={pct(m.cited_expected)} label="cited the right document" />
          <Figure value={pct(m.verified_first_time)} label="passed the check first time" />
          <Figure value={usd(m.cost_usd ?? 0)} label={`cost, ${((m.avg_latency_ms ?? 0) / 1000).toFixed(1)} s each`} />
        </View>
      ) : (
        <Text variant="caption">Not run yet. The assistant answers each question with Claude and the verifier checks it.</Text>
      )}
      {run?.error ? (
        <Text variant="caption" color={colors.today}>
          {run.error}
        </Text>
      ) : null}
      <ErrorNote message={start.error?.message} />
      {busy ? null : <Button title={`Run answer check (about ${estimate})`} variant="secondary" size="md" onPress={() => setConfirm(true)} />}
      <Sheet visible={confirm} onClose={() => setConfirm(false)} title="Run the answer check?">
        <View style={{ gap: 12 }}>
          <Text variant="body" color={colors.muted}>
            {`The assistant answers all ${s.questions} questions with Claude. This costs about ${estimate}, which counts towards today’s spending limit.`}
          </Text>
          <Button title="Run it" loading={start.isPending} onPress={() => start.mutate(s.id, { onSuccess: () => setConfirm(false) })} />
          <Button title="Not now" variant="ghost" size="md" onPress={() => setConfirm(false)} />
        </View>
      </Sheet>
    </View>
  );
}

function Figure({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ flexBasis: '46%', flexGrow: 1, backgroundColor: '#F6F4FF', borderRadius: 16, padding: 12 }}>
      <Text variant="subheading">{value}</Text>
      <Text variant="caption">{label}</Text>
    </View>
  );
}
