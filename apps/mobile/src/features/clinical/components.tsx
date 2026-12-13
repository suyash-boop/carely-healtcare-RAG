import { router } from 'expo-router';
import { memo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { KeyboardAwareScrollView, KeyboardStickyView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AllergyPill } from '@/components/health/allergy-pill';
import { MedicineArt } from '@/components/health/medicine-art';
import { Icon, type IconName } from '@/components/icons/icon';
import { Avatar } from '@/components/ui/avatar';
import { Chip, type ChipTone } from '@/components/ui/chip';
import { IconButton } from '@/components/ui/icon-button';
import { MeshBackground } from '@/components/ui/mesh-background';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Text } from '@/components/ui/text';
import { to12h } from '@/features/visits/format';
import { i18n } from '@/lib/i18n';
import { colors, fonts, shadows } from '@/theme/tokens';

import {
  absoluteUrl,
  type LabOrder,
  type MedicineOnList,
  type PatientBrief,
  type Prescription,
  type QueueResult,
  type QueueVisit,
  type Vitals,
} from './api';
import {
  ageSex,
  bpLabel,
  dosingLine,
  durationLabel,
  FLAG_LABEL,
  type Flag,
  hourLabel,
  minutesOfDay,
  PHASE_LABEL,
  railSpan,
  rangeLabel,
  rangePosition,
  type VisitPhase,
} from './format';

/* --- Layout -------------------------------------------------------------------------------- */

type ClinicScreenProps = {
  title?: string;
  subtitle?: string;
  /** Pinned under the back button (the patient strip), so it never scrolls away. */
  pinned?: ReactNode;
  children?: ReactNode;
  footer?: ReactNode;
  onBack?: () => void;
  right?: ReactNode;
  /**
   * Draws the scrolling body itself (e.g. a FlashList for a long list), given the title block
   * to put at its top. `children` are ignored when this is set.
   */
  renderBody?: (titleBlock: ReactNode) => ReactNode;
};

/** Pushed doctor screens: back button, optional pinned patient strip, scrolling body, footer. */
export function ClinicScreen({ title, subtitle, pinned, children, footer, onBack, right, renderBody }: ClinicScreenProps) {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation('common');
  const back = onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/doctor/queue')));
  const [footerHeight, setFooterHeight] = useState(0);
  const footerBottom = Math.max(insets.bottom, 14) + 6;
  // How much of the footer shows above the open keyboard (it drops its safe-area padding).
  const footerOverKeyboard = footer ? footerHeight - footerBottom + 12 : 0;
  const titleBlock = title ? (
    <View style={{ gap: 4 }}>
      <Text variant="title" accessibilityRole="header">
        {title}
      </Text>
      {subtitle ? (
        <Text variant="body" color={colors.muted}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  ) : null;
  return (
    <View style={{ flex: 1 }}>
      <MeshBackground variant="clinic" />
      <View style={{ paddingTop: insets.top + 10, paddingHorizontal: 18, gap: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <IconButton icon="back" label={t('back')} size={44} onPress={back} />
          {right}
        </View>
        {pinned}
      </View>
      {renderBody ? (
        renderBody(titleBlock)
      ) : (
        // Keeps the focused box above the keyboard (edge-to-edge Android doesn't resize for it).
        <KeyboardAwareScrollView
          keyboardShouldPersistTaps="handled"
          bottomOffset={footerOverKeyboard + 16}
          extraKeyboardSpace={footerOverKeyboard}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 16, paddingBottom: 28, gap: 16 }}
        >
          {titleBlock}
          {children}
        </KeyboardAwareScrollView>
      )}
      {footer ? (
        <KeyboardStickyView offset={{ opened: footerBottom - 12 }}>
          <View
            onLayout={(e) => setFooterHeight(e.nativeEvent.layout.height)}
            style={[
              {
                backgroundColor: 'rgba(255,255,255,0.97)',
                borderTopLeftRadius: 28,
                borderTopRightRadius: 28,
                paddingHorizontal: 18,
                paddingTop: 14,
                paddingBottom: footerBottom,
                gap: 10,
              },
              shadows.card,
            ]}
          >
            {footer}
          </View>
        </KeyboardStickyView>
      ) : null}
    </View>
  );
}

/** Who this screen is about: always visible, with allergies, so two patients never get mixed up. */
export function PatientStrip({ patient, detail }: { patient: PatientBrief; detail?: string }) {
  const { t } = useTranslation('records');
  const facts = [ageSex(patient), patient.blood_group ? t('bloodGroup', { group: patient.blood_group }) : null, detail]
    .filter(Boolean)
    .join(', ');
  return (
    <View
      style={[
        { backgroundColor: '#FFFFFF', borderRadius: 24, padding: 12, gap: 10 },
        shadows.soft,
      ]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Avatar name={patient.full_name} size={46} />
        <View style={{ flex: 1 }}>
          <Text variant="heading" numberOfLines={1}>
            {patient.full_name}
          </Text>
          {facts ? (
            <Text variant="caption" numberOfLines={1}>
              {facts}
            </Text>
          ) : null}
        </View>
      </View>
      <AllergyPill patient={patient} />
    </View>
  );
}

export function Section({ title, icon, right, children }: { title: string; icon?: IconName; right?: ReactNode; children: ReactNode }) {
  return (
    <View style={[{ backgroundColor: 'rgba(255,255,255,0.94)', borderRadius: 24, padding: 16, gap: 12 }, shadows.soft]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 28 }}>
        {icon ? <Icon name={icon} size={18} color={colors['blue-deep']} /> : null}
        <Text variant="subheading" accessibilityRole="header" style={{ flex: 1 }}>
          {title}
        </Text>
        {right}
      </View>
      {children}
    </View>
  );
}

export function Quiet({ children }: { children: string }) {
  return (
    <Text variant="caption" color={colors.subtle}>
      {children}
    </Text>
  );
}

/** Small text button for section headers ("Add", "Order"). */
export function LinkButton({ title, onPress, icon = 'plus' }: { title: string; onPress: () => void; icon?: IconName }) {
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={title}
      hitSlop={8}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: 12,
        height: 32,
        borderRadius: 16,
        backgroundColor: colors['blue-soft'],
      }}
    >
      <Icon name={icon} size={14} color={colors['blue-deep']} strokeWidth={2.2} />
      <Text variant="label" color={colors['blue-deep']} style={{ fontFamily: fonts.semibold }}>
        {title}
      </Text>
    </PressableScale>
  );
}

/* --- Queue --------------------------------------------------------------------------------- */

/** A visit already started opens the visit workspace; otherwise the patient screen. */
export function openQueueVisit(v: QueueVisit) {
  if (v.encounter_id) {
    router.push({ pathname: '/clinic/visit/[id]', params: { id: v.encounter_id } });
  } else {
    router.push({ pathname: '/clinic/patient/[id]', params: { id: v.patient.id } });
  }
}

const PHASE_INK: Record<VisitPhase, string> = {
  upcoming: colors.week,
  now: colors.today,
  late: colors.today,
  in_visit: colors['blue-deep'],
  done: colors['mint-deep'],
  no_show: colors.subtle,
};

const PHASE_RAIL: Record<VisitPhase, string> = {
  upcoming: '#BFD7FF',
  now: '#FFC861',
  late: '#FFC861',
  in_visit: colors.blue,
  done: '#9ADFC0',
  no_show: '#D5DAE2',
};

/** A booked patient in the doctor's day: time, who, why, allergies and where they are. */
export const QueueCard = memo(function QueueCard({
  visit,
  onPress,
  showDate,
}: {
  visit: QueueVisit;
  /** Gets the visit back, so a list can pass one stable handler and rows stay memoised. */
  onPress: (visit: QueueVisit) => void;
  showDate?: boolean;
}) {
  const { t } = useTranslation('common');
  const p = visit.patient;
  const [hm = '', ap = ''] = to12h(visit.time_label).split(' ');
  const done = visit.phase === 'done' || visit.phase === 'no_show';
  const phase = PHASE_LABEL[visit.phase];
  return (
    <PressableScale
      onPress={() => onPress(visit)}
      accessibilityRole="button"
      accessibilityLabel={`${phase}: ${p.full_name}, ${ageSex(p)}, ${showDate ? `${visit.date_label} ` : ''}${to12h(visit.time_label)}${visit.reason ? `, ${visit.reason}` : ''}`}
      style={[
        { flexDirection: 'row', backgroundColor: '#FFFFFF', borderRadius: 24, overflow: 'hidden', opacity: done ? 0.72 : 1 },
        shadows.soft,
      ]}
    >
      <View style={{ width: 5, backgroundColor: PHASE_RAIL[visit.phase] }} />
      <View style={{ width: 68, alignItems: 'center', justifyContent: 'center', paddingVertical: 14, gap: 2 }}>
        {/* A fixed 68pt column: its text grows only a little with large system text. */}
        {showDate ? (
          <Text variant="caption" color={colors.subtle} maxFontSizeMultiplier={1.3}>
            {visit.date_label.split(' ').slice(0, 2).join(' ')}
          </Text>
        ) : null}
        <Text variant="subheading" maxFontSizeMultiplier={1.3} style={{ fontSize: 17 }}>
          {hm}
        </Text>
        <Text variant="caption" maxFontSizeMultiplier={1.3}>
          {ap}
        </Text>
        <Text
          variant="caption"
          color={PHASE_INK[visit.phase]}
          align="center"
          maxFontSizeMultiplier={1.3}
          style={{ fontFamily: fonts.semibold, fontSize: 11.5, marginTop: 4 }}
        >
          {phase}
        </Text>
      </View>
      <View style={{ width: 1, backgroundColor: colors.line, marginVertical: 14 }} />
      <View style={{ flex: 1, padding: 14, gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Avatar name={p.full_name} size={38} ring={false} />
          <View style={{ flex: 1 }}>
            <Text variant="bodyMedium" numberOfLines={1} style={{ fontFamily: fonts.semibold }}>
              {p.full_name}
            </Text>
            <Text variant="caption" numberOfLines={1}>
              {[ageSex(p), visit.consultation_type === 'video' ? t('videoCall') : t('inPerson')].filter(Boolean).join(', ')}
            </Text>
          </View>
        </View>
        {visit.reason ? (
          <Text variant="label" color={colors['ink-soft']} numberOfLines={2}>
            “{visit.reason}”
          </Text>
        ) : null}
        <AllergyPill patient={p} compact />
      </View>
    </PressableScale>
  );
});

const FLAG_TONE: Record<Flag, { tile: string; ink: string; chip: ChipTone }> = {
  high: { tile: colors['urgent-soft'], ink: colors.urgent, chip: 'urgent' },
  low: { tile: colors['today-soft'], ink: colors.today, chip: 'today' },
  normal: { tile: colors['mint-soft'], ink: colors['mint-deep'], chip: 'verified' },
};

/** A lab result waiting for the doctor to look at it. */
export const ResultCard = memo(function ResultCard({
  result: r,
  onPress,
}: {
  result: QueueResult;
  onPress: (result: QueueResult) => void;
}) {
  const { t } = useTranslation('records');
  const tone = FLAG_TONE[r.flag];
  return (
    <PressableScale
      onPress={() => onPress(r)}
      accessibilityRole="button"
      accessibilityLabel={t('clinic.newResult', { name: r.patient.full_name, test: r.test_name, value: r.value, unit: r.unit, flag: FLAG_LABEL[r.flag] })}
      style={[{ backgroundColor: '#FFFFFF', borderRadius: 24, padding: 14, gap: 12 }, shadows.soft]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: 44, height: 44, borderRadius: 15, backgroundColor: tone.tile, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="flask" size={22} color={tone.ink} />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="bodyMedium" style={{ fontFamily: fonts.semibold }} numberOfLines={1}>
            {r.test_name}
          </Text>
          <Text variant="caption" numberOfLines={1}>
            {r.patient.full_name}, {ageSex(r.patient)}
          </Text>
        </View>
        <Chip label={FLAG_LABEL[r.flag]} tone={tone.chip} dot />
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
        <Text variant="number" color={tone.ink}>
          {r.value}
        </Text>
        <Text variant="label">{r.unit}</Text>
      </View>
      <RangeBar value={r.value} low={r.range_low} high={r.range_high} flag={r.flag} unit={r.unit} />
    </PressableScale>
  );
});

/**
 * The doctor's day as one line: each visit is a block on a track from the first booking to
 * the last, coloured by where it stands, with a needle at the current time.
 */
export function DayRail({ visits, now = new Date() }: { visits: QueueVisit[]; now?: Date }) {
  const { t } = useTranslation('records');
  const span = railSpan(visits, now);
  if (!span) return null;
  const total = span.end - span.start;
  const pct = (m: number) => `${Math.min(100, Math.max(0, ((m - span.start) / total) * 100))}%` as const;
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const showNow = nowMin >= span.start && nowMin <= span.end;
  const ticks: number[] = [];
  for (let m = span.start; m <= span.end; m += 60) ticks.push(m);
  const tickEvery = ticks.length > 7 ? 2 : 1;

  return (
    <View accessible accessibilityLabel={t('clinic.visitsBetween', { count: visits.length, from: hourLabel(span.start), to: hourLabel(span.end) })} style={{ gap: 8 }}>
      <View style={{ height: 34, justifyContent: 'center' }}>
        <View style={{ height: 10, borderRadius: 5, backgroundColor: 'rgba(36,89,194,0.08)' }} />
        {visits.map((v) => {
          const s = minutesOfDay(v.starts_at);
          const e = Math.max(s + 10, minutesOfDay(v.ends_at) || 24 * 60);
          return (
            <View
              key={v.appointment_id}
              style={{
                position: 'absolute',
                left: pct(s),
                width: `${Math.max(2.5, ((e - s) / total) * 100 - 0.6)}%`,
                height: 22,
                borderRadius: 7,
                backgroundColor: PHASE_RAIL[v.phase],
                borderWidth: 2,
                borderColor: '#FFFFFF',
              }}
            />
          );
        })}
        {showNow ? (
          <View style={{ position: 'absolute', left: pct(nowMin), top: 0, bottom: 0, alignItems: 'center', marginLeft: -6, width: 12 }}>
            <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: colors.ink, borderWidth: 2, borderColor: '#FFFFFF' }} />
            <View style={{ width: 2, flex: 1, backgroundColor: colors.ink, borderRadius: 1 }} />
          </View>
        ) : null}
      </View>
      <View style={{ height: 16 }}>
        {ticks.map((m, i) =>
          i % tickEvery === 0 ? (
            <Text
              key={m}
              variant="caption"
              color={colors.subtle}
              numberOfLines={1}
              style={[
                { position: 'absolute', fontSize: 11 },
                i === ticks.length - 1 ? { right: 0 } : { left: pct(m), marginLeft: i === 0 ? 0 : -14 },
              ]}
            >
              {hourLabel(m)}
            </Text>
          ) : null,
        )}
      </View>
    </View>
  );
}

/* --- Lab results --------------------------------------------------------------------------- */

/** Typical range as the soft middle of a bar, with the value as a marker. */
export function RangeBar({
  value,
  low,
  high,
  flag,
  unit,
}: {
  value: number;
  low?: number | null;
  high?: number | null;
  flag: Flag;
  unit: string;
}) {
  const { t } = useTranslation('records');
  const pos = rangePosition(value, low, high);
  const band = low != null && high != null ? { left: '25%', width: '50%' } : high != null ? { left: '0%', width: '50%' } : { left: '50%', width: '50%' };
  return (
    <View style={{ gap: 6 }}>
      <View style={{ height: 14, justifyContent: 'center' }}>
        <View style={{ height: 6, borderRadius: 3, backgroundColor: '#EEF1F5' }} />
        <View
          style={{
            position: 'absolute',
            left: band.left as `${number}%`,
            width: band.width as `${number}%`,
            height: 6,
            borderRadius: 3,
            backgroundColor: '#BFE8D3',
          }}
        />
        <View
          style={{
            position: 'absolute',
            left: `${pos * 100}%`,
            marginLeft: -7,
            width: 14,
            height: 14,
            borderRadius: 7,
            borderWidth: 3,
            borderColor: '#FFFFFF',
            backgroundColor: FLAG_TONE[flag].ink,
            ...shadows.soft,
          }}
        />
      </View>
      <Text variant="caption" color={colors.subtle}>
        {t('typical', { range: rangeLabel(low, high, unit) })}
      </Text>
    </View>
  );
}

/** A test that was ordered: waiting, or with its result. */
export function LabRow({ order, action }: { order: LabOrder; action?: ReactNode }) {
  const { t } = useTranslation('records');
  const r = order.result;
  if (!r) {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: 38, height: 38, borderRadius: 13, backgroundColor: colors['blue-soft'], alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="flask" size={18} color={colors['blue-deep']} />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="bodyMedium" numberOfLines={1}>
            {order.test_name}
          </Text>
          <Text variant="caption" numberOfLines={1}>
            {t(order.priority === 'urgent' ? 'orderedUrgent' : 'ordered', { date: order.ordered_label })}
          </Text>
        </View>
        {action ?? <Chip label={t('waiting')} tone="neutral" />}
      </View>
    );
  }
  const tone = FLAG_TONE[r.flag as Flag];
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: 38, height: 38, borderRadius: 13, backgroundColor: tone.tile, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="flask" size={18} color={tone.ink} />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="bodyMedium" numberOfLines={1}>
            {order.test_name}
          </Text>
          <Text variant="caption" numberOfLines={1}>
            {r.resulted_label}
          </Text>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <Text variant="subheading" color={tone.ink}>
            {r.value} <Text variant="caption">{r.unit}</Text>
          </Text>
          <Text variant="caption" color={tone.ink}>
            {FLAG_LABEL[r.flag as Flag]}
          </Text>
        </View>
      </View>
      <View style={{ paddingLeft: 50 }}>
        <RangeBar value={r.value} low={r.range_low} high={r.range_high} flag={r.flag as Flag} unit={r.unit} />
        {r.comment ? (
          <Text variant="caption" style={{ marginTop: 4 }}>
            {r.comment}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/* --- Vitals -------------------------------------------------------------------------------- */

type VitalCell = { icon: IconName; label: string; value: string; unit: string; tint: string; ink: string };

export function vitalCells(v: Vitals): VitalCell[] {
  const cells: VitalCell[] = [];
  const label = (k: 'bloodPressure' | 'heartRate' | 'temperature' | 'oxygen' | 'breathing' | 'weight') => i18n.t(`records:vitals.${k}`);
  const bp = bpLabel(v);
  if (bp) cells.push({ icon: 'pulse', label: label('bloodPressure'), value: bp, unit: 'mmHg', tint: '#FFE9EC', ink: '#B32A3C' });
  if (v.heart_rate != null) cells.push({ icon: 'heart', label: label('heartRate'), value: String(v.heart_rate), unit: 'bpm', tint: '#FFEDE3', ink: '#A6461A' });
  if (v.temperature_c != null) cells.push({ icon: 'thermometer', label: label('temperature'), value: v.temperature_c.toFixed(1), unit: '°C', tint: '#FFF3D6', ink: '#8F5500' });
  if (v.spo2 != null) cells.push({ icon: 'drop', label: label('oxygen'), value: String(v.spo2), unit: '%', tint: '#E3F0FF', ink: '#2459C2' });
  if (v.respiratory_rate != null) cells.push({ icon: 'pulse', label: label('breathing'), value: String(v.respiratory_rate), unit: '/min', tint: '#E5F6EE', ink: '#146B45' });
  if (v.weight_kg != null) cells.push({ icon: 'user', label: label('weight'), value: String(v.weight_kg), unit: 'kg', tint: '#EEF1F5', ink: colors['ink-soft'] });
  return cells;
}

export function VitalsGrid({ vitals }: { vitals: Vitals }) {
  useTranslation('records'); // re-render when the language changes
  const cells = vitalCells(vitals);
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {cells.map((c) => (
        <View
          key={c.label}
          accessible
          accessibilityLabel={`${c.label} ${c.value} ${c.unit}`}
          style={{ flexBasis: '31%', flexGrow: 1, minWidth: 96, backgroundColor: c.tint, borderRadius: 18, padding: 12, gap: 6 }}
        >
          <Icon name={c.icon} size={17} color={c.ink} />
          <Text variant="caption" color={c.ink} numberOfLines={1}>
            {c.label}
          </Text>
          <Text variant="subheading" color={colors.ink}>
            {c.value} <Text variant="caption">{c.unit}</Text>
          </Text>
        </View>
      ))}
    </View>
  );
}

/* --- Medicines and prescriptions ----------------------------------------------------------- */

export function MedicineLine({
  name,
  form,
  colour,
  imageUrl,
  lines,
  right,
}: {
  name: string;
  form?: string | null;
  colour?: string | null;
  imageUrl?: string | null;
  lines: (string | null | undefined)[];
  right?: ReactNode;
}) {
  const text = lines.filter(Boolean) as string[];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <MedicineArt form={form} colour={colour} imageUrl={absoluteUrl(imageUrl)} size={50} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyMedium" numberOfLines={3}>
          {name}
        </Text>
        {text.map((t) => (
          <Text key={t} variant="caption" numberOfLines={2}>
            {t}
          </Text>
        ))}
      </View>
      {right}
    </View>
  );
}

export function medicineOnListLines(m: MedicineOnList): string[] {
  return [
    dosingLine(m),
    m.source === 'prescribed' ? [m.prescribed_by, m.ends_label].filter(Boolean).join(', ') : i18n.t('records:clinic.addedByPatient'),
  ].filter(Boolean);
}

/** A signed prescription, drawn like a page from a prescription pad. */
export function PrescriptionCard({ rx }: { rx: Prescription }) {
  const { t } = useTranslation('records');
  return (
    <View style={[{ backgroundColor: '#FFFFFF', borderRadius: 24, overflow: 'hidden' }, shadows.soft]}>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          padding: 14,
          backgroundColor: '#F5F8FD',
          borderBottomWidth: 1,
          borderBottomColor: colors.line,
          borderStyle: 'dashed',
        }}
      >
        <View style={{ width: 40, height: 40, borderRadius: 14, backgroundColor: colors['blue-soft'], alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="rx" size={22} color={colors['blue-deep']} strokeWidth={2} />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="subheading" numberOfLines={1}>
            {rx.doctor_name}
          </Text>
          <Text variant="caption" numberOfLines={1}>
            {[rx.doctor_specialty, rx.date_label].filter(Boolean).join(', ')}
          </Text>
        </View>
        <Chip label={t('medicineCount', { count: rx.items.length })} tone="week" />
      </View>
      <View style={{ padding: 14, gap: 14 }}>
        {rx.diagnosis ? (
          <Text variant="label" color={colors['ink-soft']}>
            {t('forDiagnosis', { diagnosis: rx.diagnosis })}
          </Text>
        ) : null}
        {rx.items.map((it) => (
          <MedicineLine
            key={it.id}
            name={it.name}
            form={it.form}
            colour={it.colour}
            imageUrl={it.image_url}
            lines={[
              dosingLine(it),
              durationLabel(it.duration_days),
            ]}
            right={<Chip label={it.prescription_only ? t('rx') : t('otc')} tone={it.prescription_only ? 'prescription' : 'otc'} />}
          />
        ))}
        {rx.note ? (
          <Text variant="caption" color={colors['ink-soft']}>
            {rx.note}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/* --- Timeline ------------------------------------------------------------------------------ */

export type TimelineEntry = { key: string; when: string; title: string; detail?: string | null; icon: IconName; tint: string; ink: string };

/** A vertical line of what happened, newest first. */
export function Timeline({ entries }: { entries: TimelineEntry[] }) {
  return (
    <View>
      {entries.map((e, i) => (
        <View key={e.key} style={{ flexDirection: 'row', gap: 12 }}>
          <View style={{ alignItems: 'center', width: 34 }}>
            <View style={{ width: 34, height: 34, borderRadius: 12, backgroundColor: e.tint, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={e.icon} size={16} color={e.ink} />
            </View>
            {i < entries.length - 1 ? <View style={{ width: 2, flex: 1, minHeight: 14, backgroundColor: colors.line, marginVertical: 4 }} /> : null}
          </View>
          <View style={{ flex: 1, paddingBottom: i < entries.length - 1 ? 16 : 0, gap: 2 }}>
            <Text variant="caption" color={colors.subtle}>
              {e.when}
            </Text>
            <Text variant="bodyMedium">{e.title}</Text>
            {e.detail ? (
              <Text variant="caption" numberOfLines={3}>
                {e.detail}
              </Text>
            ) : null}
          </View>
        </View>
      ))}
    </View>
  );
}

/** A label and value on one row (profile facts). */
export function FactRow({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
      <Text variant="label" color={colors.subtle}>
        {label}
      </Text>
      <Text variant="label" color={colors.ink} style={{ flexShrink: 1, textAlign: 'right' }}>
        {value}
      </Text>
    </View>
  );
}
