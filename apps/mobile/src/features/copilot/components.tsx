import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState, type ReactNode } from 'react';
import { ScrollView, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { FadeIn, useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';

import { Icon, type IconName } from '@/components/icons/icon';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Chip, type ChipTone } from '@/components/ui/chip';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { ageSex } from '@/features/clinical/format';
import { ErrorNote } from '@/features/visits/components';
import { colors, fonts, gradients, shadows } from '@/theme/tokens';

import {
  isUnavailable,
  useMakeSummary,
  usePatientSummary,
  type CopilotStatus,
  type Escalation,
  type Point,
  type RxWarning,
  type SourceRef,
  type Summary,
} from './api';
import { citeNumber, kindLabel } from './format';
import { clock12h } from '@/features/visits/format';

/* --- Small pieces -------------------------------------------------------------------------- */

/** The copilot's mark: a violet orb with the sparkle. Violet always means the AI made it. */
export function CopilotMark({ size = 32 }: { size?: number }) {
  return (
    <View style={[{ width: size, height: size, borderRadius: size / 2, overflow: 'hidden' }, size >= 40 ? shadows.violet : null]}>
      <LinearGradient
        colors={[...gradients.assistant]}
        start={{ x: 0.1, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}
      >
        <Icon name="sparkle" size={Math.round(size * 0.5)} color="#FFFFFF" />
      </LinearGradient>
    </View>
  );
}

/** Three violet dots breathing while the copilot works. */
export function ThinkingDots() {
  const t = useSharedValue(0);
  const reduceMotion = useReducedMotion();
  useEffect(() => {
    t.value = reduceMotion ? 1 : withRepeat(withTiming(1, { duration: 900 }), -1, true);
  }, [t, reduceMotion]);
  const style = useAnimatedStyle(() => ({ opacity: 0.35 + t.value * 0.65 }));
  return (
    <Animated.View style={[{ flexDirection: 'row', gap: 4 }, style]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {[0, 1, 2].map((i) => (
        <View key={i} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.violet }} />
      ))}
    </Animated.View>
  );
}

/** Cycles through what the copilot is doing, so a 15-second wait feels like progress. */
function useStageText(stages: string[], every = 4500) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setI((x) => Math.min(x + 1, stages.length - 1)), every);
    return () => clearInterval(id);
  }, [stages.length, every]);
  return stages[i]!;
}

/** Why the copilot can't help right now. The doctor's normal workflow carries on. */
export function CopilotUnavailableNote({
  reason,
  code,
  style,
}: {
  reason: string | null | undefined;
  code?: CopilotStatus['code'] | string;
  style?: StyleProp<ViewStyle>;
}) {
  const icon: IconName = code === 'no_consent' ? 'lock' : code === 'limit' ? 'clock' : 'sparkle';
  return (
    <View
      accessibilityRole="text"
      accessibilityLiveRegion="polite"
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          backgroundColor: '#F4F3FA',
          borderRadius: 18,
          paddingVertical: 12,
          paddingHorizontal: 14,
          borderWidth: 1,
          borderColor: '#E7E4F5',
        },
        style,
      ]}
    >
      <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} size={15} color={colors['violet-deep']} />
      </View>
      <Text variant="label" color={colors['ink-soft']} style={{ flex: 1 }}>
        {reason || 'The copilot isn’t available right now.'}
      </Text>
    </View>
  );
}

/* --- Citations and sources ----------------------------------------------------------------- */

/** Small numbered violet chips; each opens the source it points to. */
export function CitationChips({
  cites,
  sources,
  onCite,
}: {
  cites: string[];
  sources: SourceRef[];
  onCite: (label: string) => void;
}) {
  const known = cites.filter((c) => citeNumber(c, sources) > 0);
  if (!known.length) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {known.map((c) => {
        const n = citeNumber(c, sources);
        return (
          <PressableScale
            key={c}
            onPress={() => onCite(c)}
            hitSlop={10}
            accessibilityRole="link"
            accessibilityLabel={`Source ${n}: ${sources[n - 1]!.title}`}
            style={{
              minWidth: 24,
              height: 24,
              borderRadius: 12,
              paddingHorizontal: 7,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: colors['violet-soft'],
              borderWidth: 1,
              borderColor: 'rgba(124,108,242,0.25)',
            }}
          >
            <Text style={{ fontFamily: fonts.semibold, fontSize: 11.5, color: colors['violet-deep'] }}>{n}</Text>
          </PressableScale>
        );
      })}
    </View>
  );
}

/** A point with its citation numbers flowing at the end of the text, like footnotes. */
export function PointText({
  point,
  sources,
  onCite,
  color = colors.ink,
}: {
  point: Point;
  sources: SourceRef[];
  onCite: (label: string) => void;
  color?: string;
}) {
  const cites = point.cites.filter((c) => citeNumber(c, sources) > 0);
  return (
    <Text variant="body" color={color} style={{ lineHeight: 22 }}>
      {point.text}
      {cites.map((c) => (
        <Text
          key={c}
          onPress={() => onCite(c)}
          accessibilityRole="link"
          accessibilityLabel={`Source ${citeNumber(c, sources)}`}
          style={{ fontFamily: fonts.semibold, fontSize: 11.5, color: colors['violet-deep'], backgroundColor: colors['violet-soft'] }}
        >
          {` ${citeNumber(c, sources)} `}
        </Text>
      ))}
    </Text>
  );
}

const isRecord = (s: SourceRef) => s.label.startsWith('R');

function SourceBody({ source: s, maxHeight = 300 }: { source: SourceRef; maxHeight?: number }) {
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon name={isRecord(s) ? 'user' : 'document'} size={18} color={colors['violet-deep']} />
        <Text variant="subheading" style={{ flex: 1 }}>
          {s.title}
        </Text>
      </View>
      <Text variant="caption">{isRecord(s) ? 'From the patient’s record' : 'From the drug reference library'}</Text>
      <ScrollView style={{ maxHeight }} nestedScrollEnabled>
        <View style={{ backgroundColor: '#F6F4FF', borderRadius: 16, padding: 14 }}>
          <Text variant="body" color={colors['ink-soft']}>
            {s.text}
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

/** Every source behind an AI output, opened on the one that was tapped. */
export function SourceSheet({ sources, label, onClose }: { sources: SourceRef[]; label: string | null; onClose: () => void }) {
  return (
    <Sheet visible={label != null} onClose={onClose} title="Sources">
      {label != null ? <SourceTabs key={label} sources={sources} initial={label} /> : null}
    </Sheet>
  );
}

function SourceTabs({ sources, initial }: { sources: SourceRef[]; initial: string }) {
  const [current, setCurrent] = useState(initial);
  const source = sources.find((s) => s.label === current) ?? sources[0];
  if (!source) return <Text variant="body">No sources for this one.</Text>;
  return (
    <View style={{ gap: 12 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {sources.map((s, i) => (
          <Chip
            key={s.label}
            label={`${i + 1}. ${s.title.length > 26 ? `${s.title.slice(0, 25)}…` : s.title}`}
            tone={s.label === source.label ? 'ai' : 'neutral'}
            onPress={() => setCurrent(s.label)}
          />
        ))}
      </ScrollView>
      <SourceBody source={source} />
    </View>
  );
}

/* --- Patient summary ----------------------------------------------------------------------- */

const SUMMARY_STAGES = ['Reading the records…', 'Writing a short summary…', 'Checking each point against the records…'];

/** The copilot's cited summary of a patient's records, near the top of the patient screen. */
export function CopilotSummaryCard({ patientId }: { patientId: string }) {
  const state = usePatientSummary(patientId);
  const make = useMakeSummary(patientId);
  const [cite, setCite] = useState<string | null>(null);

  if (state.isPending) return <SummaryShell>{<SkeletonLines />}</SummaryShell>;
  if (state.isError) {
    return <CopilotUnavailableNote reason={`Couldn’t reach the copilot. ${state.error.message}`} />;
  }

  const { status, summary } = state.data;
  const failed = make.error;
  const blocked = !status.available || isUnavailable(failed);
  const reason = isUnavailable(failed) ? failed!.message : status.reason;
  const code = isUnavailable(failed) ? (failed as { code?: string }).code : status.code;

  if (make.isPending) return <SummaryWorking />;

  if (!summary) {
    if (blocked) return <CopilotUnavailableNote reason={reason} code={code} />;
    return (
      <SummaryShell>
        <Text variant="body" color={colors.muted}>
          A short summary of this patient’s records. Every point links to the record it came from.
        </Text>
        <ErrorNote message={failed?.message} />
        <Button
          title="Summarise with copilot"
          variant="assistant"
          size="md"
          icon={<Icon name="sparkle" size={16} color="#FFFFFF" />}
          onPress={() => make.mutate()}
        />
      </SummaryShell>
    );
  }

  return (
    <>
      <SummaryView
        summary={summary}
        onCite={setCite}
        refresh={
          summary.stale && !blocked ? (
            <PressableScale
              onPress={() => make.mutate()}
              accessibilityRole="button"
              accessibilityLabel="Refresh the summary"
              hitSlop={8}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                height: 32,
                paddingHorizontal: 12,
                borderRadius: 16,
                backgroundColor: colors['violet-soft'],
              }}
            >
              <Icon name="refresh" size={14} color={colors['violet-deep']} strokeWidth={2.2} />
              <Text variant="label" color={colors['violet-deep']} style={{ fontFamily: fonts.semibold }}>
                Refresh
              </Text>
            </PressableScale>
          ) : null
        }
        footer={
          <>
            {failed && !isUnavailable(failed) ? <ErrorNote message={failed.message} /> : null}
            {blocked && summary.stale ? <CopilotUnavailableNote reason={reason} code={code} /> : null}
          </>
        }
      />
      <SourceSheet sources={summary.sources} label={cite} onClose={() => setCite(null)} />
    </>
  );
}

/** White card with the violet header strip every copilot output wears. */
function SummaryShell({
  children,
  title = 'Copilot summary',
  caption,
  right,
}: {
  children: ReactNode;
  title?: string;
  caption?: string;
  right?: ReactNode;
}) {
  return (
    <Animated.View entering={FadeIn.duration(240)} style={[{ backgroundColor: '#FFFFFF', borderRadius: 26 }, shadows.soft]}>
      <View style={{ borderRadius: 26, overflow: 'hidden' }}>
        <LinearGradient
          colors={['#EFEBFF', 'rgba(255,255,255,0)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8 }}
        >
          <CopilotMark size={34} />
          <View style={{ flex: 1 }}>
            <Text variant="subheading" accessibilityRole="header" color={colors['violet-deep']}>
              {title}
            </Text>
            {caption ? <Text variant="caption">{caption}</Text> : null}
          </View>
          {right}
        </LinearGradient>
        <View style={{ paddingHorizontal: 16, paddingBottom: 16, paddingTop: 4, gap: 12 }}>{children}</View>
      </View>
    </Animated.View>
  );
}

function SkeletonLines() {
  const t = useSharedValue(0);
  const reduceMotion = useReducedMotion();
  useEffect(() => {
    t.value = reduceMotion ? 0.5 : withRepeat(withTiming(1, { duration: 1100 }), -1, true);
  }, [t, reduceMotion]);
  const style = useAnimatedStyle(() => ({ opacity: 0.45 + t.value * 0.4 }));
  return (
    <Animated.View style={[{ gap: 8 }, style]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {[92, 100, 74].map((w) => (
        <View key={w} style={{ width: `${w}%`, height: 11, borderRadius: 6, backgroundColor: '#ECE8FF' }} />
      ))}
    </Animated.View>
  );
}

function SummaryWorking() {
  const stage = useStageText(SUMMARY_STAGES);
  return (
    <SummaryShell caption="This takes about 15 seconds">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }} accessibilityLiveRegion="polite">
        <ThinkingDots />
        <Text variant="label" color={colors['violet-deep']} style={{ flex: 1 }}>
          {stage}
        </Text>
      </View>
      <SkeletonLines />
    </SummaryShell>
  );
}

function SummaryView({
  summary: s,
  onCite,
  refresh,
  footer,
}: {
  summary: Summary;
  onCite: (label: string) => void;
  refresh: ReactNode;
  footer: ReactNode;
}) {
  return (
    <SummaryShell
      caption={`Written ${s.created_label}`}
      right={s.stale ? <Chip label="Out of date" tone="today" dot /> : null}
    >
      <Text variant="subheading" style={{ fontSize: 17, lineHeight: 23 }}>
        {s.headline}
      </Text>

      {s.watch_outs.length ? (
        <View style={{ backgroundColor: colors['today-soft'], borderRadius: 18, padding: 12, gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Icon name="alert" size={15} color={colors.today} strokeWidth={2.2} />
            <Text variant="label" color={colors.today} style={{ fontFamily: fonts.semibold }}>
              Watch out
            </Text>
          </View>
          {s.watch_outs.map((p, i) => (
            <Bullet key={i} ink={colors.today}>
              <PointText point={p} sources={s.sources} onCite={onCite} />
            </Bullet>
          ))}
        </View>
      ) : null}

      {s.sections.map((sec) => (
        <View key={sec.title} style={{ gap: 6 }}>
          <Text variant="label" color={colors.subtle} style={{ fontFamily: fonts.semibold, textTransform: 'uppercase', fontSize: 11.5, letterSpacing: 0.6 }}>
            {sec.title}
          </Text>
          {sec.points.map((p, i) => (
            <Bullet key={i} ink={colors.violet}>
              <PointText point={p} sources={s.sources} onCite={onCite} />
            </Bullet>
          ))}
        </View>
      ))}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
        {s.sources.length ? (
          <Chip
            label={`Checked against ${s.sources.length} ${s.sources.length === 1 ? 'source' : 'sources'}`}
            tone="ai"
            check
            onPress={() => onCite(s.sources[0]!.label)}
          />
        ) : null}
        <View style={{ flex: 1 }} />
        {refresh}
      </View>
      {s.removed > 0 ? (
        <Text variant="caption" color={colors['violet-deep']}>
          {s.removed === 1
            ? '1 point removed by the checker: the records didn’t back it up.'
            : `${s.removed} points removed by the checker: the records didn’t back them up.`}
        </Text>
      ) : null}
      <Text variant="caption" color={colors.subtle}>
        Made by the copilot from this patient’s records. Check before acting on it.
      </Text>
      {footer}
    </SummaryShell>
  );
}

function Bullet({ children, ink }: { children: ReactNode; ink: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: ink, marginTop: 8 }} />
      <View style={{ flex: 1 }}>{children}</View>
    </View>
  );
}

/* --- Prescription warnings ----------------------------------------------------------------- */

const SEVERITY = {
  serious: { label: 'Serious', tone: 'urgent' as ChipTone, rail: colors.emergency, tint: '#FFF6F7', ink: colors.urgent },
  caution: { label: 'Caution', tone: 'today' as ChipTone, rail: '#E09B1A', tint: '#FFFBF2', ink: colors.today },
};

/** One thing the prescription check found. Its sources open in place (it lives in a sheet). */
export function WarningCard({ warning: w, sources }: { warning: RxWarning; sources: SourceRef[] }) {
  const tone = SEVERITY[w.severity];
  const [open, setOpen] = useState<string | null>(null);
  const source = open ? sources.find((s) => s.label === open) : undefined;
  return (
    <View
      accessibilityRole={w.severity === 'serious' ? 'alert' : undefined}
      style={{ flexDirection: 'row', backgroundColor: tone.tint, borderRadius: 20, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(14,19,32,0.05)' }}
    >
      <View style={{ width: 5, backgroundColor: tone.rail }} />
      <View style={{ flex: 1, padding: 14, gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Icon name="alert" size={17} color={tone.ink} strokeWidth={2.2} />
          <Text variant="bodyMedium" color={tone.ink} style={{ flex: 1, fontFamily: fonts.semibold }}>
            {kindLabel(w.kind)}
          </Text>
          <Chip label={tone.label} tone={tone.tone} dot />
        </View>
        {w.medicines.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {w.medicines.map((m) => (
              <Chip key={m} label={m} tone="glass" icon={<Icon name="pill" size={12} color={colors['ink-soft']} />} />
            ))}
          </View>
        ) : null}
        <Text variant="body" color={colors['ink-soft']}>
          {w.message}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text variant="caption" color={colors['violet-deep']}>
            Sources
          </Text>
          <CitationChips cites={w.cites} sources={sources} onCite={(c) => setOpen((x) => (x === c ? null : c))} />
          {!w.cites.some((c) => citeNumber(c, sources) > 0) ? (
            <Text variant="caption" color={colors.subtle}>
              none given
            </Text>
          ) : null}
        </View>
        {source ? (
          <Animated.View entering={FadeIn.duration(180)} style={{ backgroundColor: '#FFFFFF', borderRadius: 16, padding: 12 }}>
            <SourceBody source={source} maxHeight={180} />
          </Animated.View>
        ) : null}
      </View>
    </View>
  );
}

/* --- Alerts from patients' chats ----------------------------------------------------------- */

export const ESCALATION_KIND: Record<
  Escalation['kind'],
  { label: string; long: string; icon: IconName; tone: ChipTone; rail: string; ink: string; tint: string }
> = {
  emergency: {
    label: 'Emergency',
    long: 'Emergency in the assistant chat',
    icon: 'alert',
    tone: 'urgent',
    rail: colors.emergency,
    ink: colors.urgent,
    tint: colors['urgent-soft'],
  },
  asked_doctor: {
    label: 'Asked for you',
    long: 'Asked to talk to a doctor',
    icon: 'stethoscope',
    tone: 'today',
    rail: '#FFC861',
    ink: colors.today,
    tint: colors['today-soft'],
  },
  unanswered: {
    label: 'Couldn’t answer',
    long: 'The assistant couldn’t answer',
    icon: 'chat',
    tone: 'neutral',
    rail: '#C9D0DB',
    ink: colors['ink-soft'],
    tint: '#F2F4F7',
  },
};

/** An alert in the copilot inbox: who, what kind, and the patient's own words. */
export function EscalationRow({ escalation: e, onPress }: { escalation: Escalation; onPress: () => void }) {
  const k = ESCALATION_KIND[e.kind];
  const when = clock12h(e.when_label);
  const handled = e.status === 'handled';
  const urgent = e.kind === 'emergency' && !handled;
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${k.label}${handled ? ', handled' : ''}: ${e.patient.full_name}, ${e.detail ? `${e.detail}, ` : ''}${when}. They said: ${e.excerpt}`}
      style={[{ backgroundColor: '#FFFFFF', borderRadius: 24, overflow: 'hidden', opacity: handled ? 0.7 : 1 }, shadows.soft]}
    >
      {/* What kind of alert, and when: a coloured band across the top. */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          paddingHorizontal: 14,
          paddingVertical: 9,
          backgroundColor: handled ? '#F2F4F7' : k.tint,
          overflow: 'hidden',
        }}
      >
        {urgent ? <LinearGradient colors={[...gradients.emergency]} style={{ position: 'absolute', inset: 0 }} /> : null}
        <Icon name={k.icon} size={15} color={urgent ? '#FFFFFF' : handled ? colors.muted : k.ink} strokeWidth={2.2} />
        <Text
          variant="label"
          color={urgent ? '#FFFFFF' : handled ? colors.muted : k.ink}
          style={{ flex: 1, fontFamily: fonts.semibold }}
          numberOfLines={1}
        >
          {handled ? `${k.label}, handled` : e.detail && e.kind === 'emergency' ? e.detail : k.label}
        </Text>
        <Text variant="caption" color={urgent ? 'rgba(255,255,255,0.9)' : colors.muted}>
          {when}
        </Text>
      </View>

      <View style={{ padding: 14, gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Avatar name={e.patient.full_name} size={40} ring={false} />
          <View style={{ flex: 1 }}>
            <Text variant="bodyMedium" numberOfLines={1} style={{ fontFamily: fonts.semibold }}>
              {e.patient.full_name}
            </Text>
            <Text variant="caption" numberOfLines={1}>
              {ageSex(e.patient)}
            </Text>
          </View>
          <Icon name="chevronRight" size={18} color={colors.subtle} />
        </View>
        <View style={{ backgroundColor: '#F5F7FB', borderRadius: 16, borderTopLeftRadius: 6, paddingHorizontal: 12, paddingVertical: 10 }}>
          <Text variant="label" color={colors['ink-soft']} numberOfLines={3}>
            “{e.excerpt}”
          </Text>
        </View>
      </View>
    </PressableScale>
  );
}
