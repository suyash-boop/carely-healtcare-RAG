import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { memo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ScrollView, View } from 'react-native';
import { KeyboardAwareScrollView, KeyboardStickyView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icons/icon';
import { Avatar } from '@/components/ui/avatar';
import { Chip, type ChipTone } from '@/components/ui/chip';
import { IconButton } from '@/components/ui/icon-button';
import { MeshBackground } from '@/components/ui/mesh-background';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Text } from '@/components/ui/text';
import { colors, shadows } from '@/theme/tokens';

import type { Appointment, ConsultationType, DaySlots, DoctorCard, Slot } from './api';
import {
  dayPartLabel,
  dayPartTimesLabel,
  daysFromNow,
  groupByDayPart,
  relativeDay,
  splitDateLabel,
  statusLabel,
  to12h,
  visitTypeLabel,
} from './format';

const STUB_ACTIVE = ['#DCEBFF', '#BCD5FF'] as const;
const STUB_TODAY = ['#FFF0C2', '#FFDC85'] as const;
const STUB_INACTIVE = ['#F2F4F7', '#E3E6EC'] as const;

/** "Thu 12 Dec, 10:30" -> "Thu 12 Dec, 10:30 am" */
export function whenLabel12h(label: string): string {
  const i = label.lastIndexOf(', ');
  return i === -1 ? label : `${label.slice(0, i)}, ${to12h(label.slice(i + 2))}`;
}

/* --- Layout -------------------------------------------------------------------------- */

type StackScreenProps = {
  title: string;
  subtitle?: string;
  children: ReactNode;
  /** Pinned to the bottom (summary and main action). */
  footer?: ReactNode;
  onBack?: () => void;
};

/** Pushed screens in the visits flow: back button, large title, scrolling body, pinned footer. */
export function StackScreen({ title, subtitle, children, footer, onBack }: StackScreenProps) {
  const { t } = useTranslation('common');
  const insets = useSafeAreaInsets();
  const back = onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/patient/visits')));
  const [footerHeight, setFooterHeight] = useState(0);
  const footerBottom = Math.max(insets.bottom, 14) + 6;
  // How much of the footer shows above the open keyboard (it drops its safe-area padding).
  const footerOverKeyboard = footer ? footerHeight - footerBottom + 12 : 0;
  return (
    <View style={{ flex: 1 }}>
      <MeshBackground />
      <View style={{ paddingTop: insets.top + 10, paddingHorizontal: 18 }}>
        <IconButton icon="back" label={t('back')} size={44} onPress={back} testID="stack-back" />
      </View>
      {/* Keeps the focused box above the keyboard (edge-to-edge Android doesn't resize
          the screen for it); the footer rides on top of the keyboard. */}
      <KeyboardAwareScrollView
        keyboardShouldPersistTaps="handled"
        bottomOffset={footerOverKeyboard + 16}
        extraKeyboardSpace={footerOverKeyboard}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 18, paddingTop: 16, paddingBottom: 28, gap: 18 }}
      >
        <View style={{ gap: 6 }}>
          <Text variant="title" accessibilityRole="header">
            {title}
          </Text>
          {subtitle ? (
            <Text variant="body" color={colors.muted}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {children}
      </KeyboardAwareScrollView>
      {footer ? (
        <KeyboardStickyView offset={{ opened: footerBottom - 12 }}>
          <View
            onLayout={(e) => setFooterHeight(e.nativeEvent.layout.height)}
            style={[
              {
                backgroundColor: 'rgba(255,255,255,0.96)',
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

export function SectionTitle({ children, right }: { children: string; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 24 }}>
      <Text variant="subheading" accessibilityRole="header">
        {children}
      </Text>
      {right}
    </View>
  );
}

export function ErrorNote({ message }: { message: string | null | undefined }) {
  if (!message) return null;
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{ backgroundColor: colors['urgent-soft'], borderRadius: 14, paddingVertical: 10, paddingHorizontal: 14 }}
    >
      <Text variant="label" color={colors.urgent}>
        {message}
      </Text>
    </View>
  );
}

/* --- The visit ticket ---------------------------------------------------------------- */

function statusTone(a: Appointment): ChipTone {
  if (a.status === 'cancelled' || a.status === 'no_show') return 'urgent';
  if (a.status === 'completed') return 'verified';
  return daysFromNow(a.starts_at) === 0 ? 'today' : 'week';
}

/**
 * A visit drawn as a ticket: a tinted date stub on the left, torn along a dotted line,
 * then the time, doctor and kind of visit. Today's visit gets a warm stub.
 */
export const VisitTicket = memo(function VisitTicket({
  appointment: a,
  onPress,
  testID,
}: {
  appointment: Appointment;
  /** Gets the appointment back, so a list can pass one stable handler and rows stay memoised. */
  onPress?: (appointment: Appointment) => void;
  testID?: string;
}) {
  const { t } = useTranslation('visits');
  const { weekday, day, month } = splitDateLabel(a.date_label);
  const active = a.status === 'booked';
  const isToday = active && daysFromNow(a.starts_at) === 0;
  const stub = !active ? STUB_INACTIVE : isToday ? STUB_TODAY : STUB_ACTIVE;
  const stubInk = !active ? colors.subtle : isToday ? colors.today : colors['blue-deep'];
  const chip = active ? relativeDay(a.starts_at) : statusLabel(a.status);
  const spoken = t('ticketA11y', {
    status: statusLabel(a.status),
    doctor: a.doctor.full_name,
    date: a.date_label,
    time: to12h(a.time_label),
    type: visitTypeLabel(a.consultation_type),
  });

  return (
    <PressableScale
      onPress={onPress ? () => onPress(a) : undefined}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : 'summary'}
      accessibilityLabel={spoken}
      testID={testID}
      style={[{ flexDirection: 'row', borderRadius: 28, backgroundColor: '#FFFFFF' }, shadows.card]}
    >
      <LinearGradient
        colors={stub}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{
          width: 88,
          borderTopLeftRadius: 28,
          borderBottomLeftRadius: 28,
          alignItems: 'center',
          justifyContent: 'center',
          paddingVertical: 18,
        }}
      >
        {/* A fixed-width stub: its big date grows only a little with large text (the whole
            ticket is read out as one label anyway). */}
        <Text variant="label" color={stubInk} maxFontSizeMultiplier={1.4}>
          {weekday}
        </Text>
        <Text variant="bigNumber" color={stubInk} maxFontSizeMultiplier={1.15} style={{ marginVertical: 2 }}>
          {day}
        </Text>
        <Text variant="label" color={stubInk} maxFontSizeMultiplier={1.4}>
          {month}
        </Text>
      </LinearGradient>

      <View style={{ width: 1, marginVertical: 14, justifyContent: 'space-between' }} importantForAccessibility="no-hide-descendants">
        {Array.from({ length: 9 }, (_, i) => (
          <View key={i} style={{ width: 1, height: 5, backgroundColor: colors.line }} />
        ))}
      </View>

      <View style={{ flex: 1, padding: 16, gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
          <Chip label={chip} tone={statusTone(a)} dot={active} />
          {onPress ? <Icon name="chevronRight" size={18} color={colors.subtle} /> : null}
        </View>
        <Text
          variant="number"
          color={active ? colors.ink : colors.subtle}
          style={{ textDecorationLine: a.status === 'cancelled' ? 'line-through' : 'none' }}
        >
          {to12h(a.time_label)}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Avatar name={a.doctor.full_name} size={34} ring={false} />
          <View style={{ flex: 1 }}>
            <Text variant="bodyMedium" numberOfLines={1}>
              {a.doctor.full_name}
            </Text>
            <Text variant="caption" numberOfLines={1}>
              {a.doctor.specialty_name}
            </Text>
          </View>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Icon name={a.consultation_type === 'video' ? 'video' : 'location'} size={15} color={colors.muted} />
          <Text variant="caption" numberOfLines={1} style={{ flex: 1 }}>
            {a.consultation_type === 'video'
              ? visitTypeLabel('video')
              : [a.doctor.department, a.doctor.hospital].filter(Boolean).join(', ') || visitTypeLabel('in_person')}
          </Text>
        </View>
      </View>
    </PressableScale>
  );
});

/* --- Doctors ------------------------------------------------------------------------- */

export const DoctorRow = memo(function DoctorRow({
  doctor,
  onPress,
  testID,
}: {
  doctor: DoctorCard;
  onPress?: (doctor: DoctorCard) => void;
  testID?: string;
}) {
  const { t } = useTranslation('visits');
  const details = [doctor.specialty_name, doctor.years_experience ? t('years', { n: doctor.years_experience }) : null]
    .filter(Boolean)
    .join(', ');
  return (
    <PressableScale
      onPress={onPress ? () => onPress(doctor) : undefined}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : 'summary'}
      accessibilityLabel={
        doctor.next_available_label
          ? t('doctorA11yNext', { name: doctor.full_name, details, when: whenLabel12h(doctor.next_available_label) })
          : `${doctor.full_name}, ${details}`
      }
      testID={testID}
      style={[{ backgroundColor: '#FFFFFF', borderRadius: 24, padding: 14, flexDirection: 'row', gap: 12, alignItems: 'center' }, shadows.soft]}
    >
      <Avatar name={doctor.full_name} size={54} />
      <View style={{ flex: 1, gap: 4 }}>
        <Text variant="subheading" numberOfLines={1}>
          {doctor.full_name}
        </Text>
        <Text variant="label" color={colors['ink-soft']} numberOfLines={1}>
          {details}
        </Text>
        {doctor.qualifications ? (
          <Text variant="caption" numberOfLines={1}>
            {doctor.qualifications}
          </Text>
        ) : null}
        {doctor.next_available_label ? (
          <Chip
            label={t('nextFree', { when: whenLabel12h(doctor.next_available_label) })}
            tone="verified"
            style={{ marginTop: 4 }}
          />
        ) : (
          <Chip label={t('noFreeTimes')} tone="neutral" style={{ marginTop: 4 }} />
        )}
      </View>
      {onPress ? <Icon name="chevronRight" size={18} color={colors.subtle} /> : null}
    </PressableScale>
  );
});

/* --- Visit type ---------------------------------------------------------------------- */

export function TypePicker({
  offered,
  value,
  onChange,
  place,
}: {
  offered: ConsultationType[];
  value: ConsultationType;
  onChange: (v: ConsultationType) => void;
  place?: string | null;
}) {
  const { t } = useTranslation('visits');
  const options: { value: ConsultationType; icon: 'location' | 'video'; detail: string }[] = [
    { value: 'in_person', icon: 'location', detail: place || t('atClinic') },
    { value: 'video', icon: 'video', detail: t('fromHome') },
  ];
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={t('kindOfVisit')} style={{ flexDirection: 'row', gap: 10 }}>
      {options
        .filter((o) => offered.includes(o.value))
        .map((o) => {
          const on = value === o.value;
          return (
            <PressableScale
              key={o.value}
              onPress={() => onChange(o.value)}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${visitTypeLabel(o.value)}, ${o.detail}`}
              style={[
                {
                  flex: 1,
                  borderRadius: 22,
                  padding: 14,
                  gap: 10,
                  backgroundColor: on ? colors.ink : '#FFFFFF',
                },
                on ? shadows.raised : shadows.soft,
              ]}
            >
              <View
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 19,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: on ? 'rgba(255,255,255,0.14)' : colors['blue-soft'],
                }}
              >
                <Icon name={o.icon} size={19} color={on ? '#FFFFFF' : colors['blue-deep']} />
              </View>
              <View style={{ gap: 2 }}>
                <Text variant="bodyMedium" color={on ? '#FFFFFF' : colors.ink}>
                  {visitTypeLabel(o.value)}
                </Text>
                <Text variant="caption" color={on ? 'rgba(255,255,255,0.72)' : colors.muted} numberOfLines={2}>
                  {o.detail}
                </Text>
              </View>
            </PressableScale>
          );
        })}
    </View>
  );
}

/* --- Picking a time ------------------------------------------------------------------ */

/** Two weeks of days as pills. Days without a free time are dimmed and can't be chosen. */
export function DateStrip({
  days,
  selected,
  onSelect,
}: {
  days: DaySlots[];
  selected: string | null;
  onSelect: (date: string) => void;
}) {
  const { t } = useTranslation('visits');
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={{ gap: 8, paddingHorizontal: 18, paddingVertical: 6 }}
      style={{ marginHorizontal: -18 }}
      accessibilityRole="radiogroup"
      accessibilityLabel={t('day')}
    >
      {days.map((d) => {
        const free = d.slots.length;
        const on = selected === d.date;
        return (
          <PressableScale
            key={d.date}
            onPress={() => onSelect(d.date)}
            disabled={!free}
            accessibilityRole="radio"
            accessibilityState={{ selected: on, disabled: !free }}
            accessibilityLabel={`${d.label}, ${free ? t('freeTimes', { n: free }) : t('noFreeTimesShort')}`}
            testID="booking-day"
            style={[
              {
                width: 60,
                minHeight: 82,
                paddingVertical: 6,
                borderRadius: 22,
                alignItems: 'center',
                justifyContent: 'center',
                gap: 3,
                backgroundColor: on ? colors.ink : free ? '#FFFFFF' : 'rgba(255,255,255,0.45)',
              },
              on ? shadows.raised : free ? shadows.soft : null,
            ]}
          >
            <Text variant="caption" color={on ? 'rgba(255,255,255,0.72)' : free ? colors.muted : colors.subtle} maxFontSizeMultiplier={1.3}>
              {d.weekday}
            </Text>
            <Text variant="number" color={on ? '#FFFFFF' : free ? colors.ink : colors.subtle} maxFontSizeMultiplier={1.3} style={{ fontSize: 22 }}>
              {d.day}
            </Text>
            <View
              style={{
                width: 6,
                height: 6,
                borderRadius: 3,
                backgroundColor: free ? (on ? '#C3E890' : colors.mint) : 'transparent',
              }}
            />
          </PressableScale>
        );
      })}
    </ScrollView>
  );
}

export function SlotGrid({
  slots,
  selected,
  onSelect,
}: {
  slots: Slot[];
  selected: string | null;
  onSelect: (startsAt: string) => void;
}) {
  useTranslation('visits'); // re-render when the language changes
  return (
    <View style={{ gap: 16 }}>
      {groupByDayPart(slots).map((group) => (
        <View key={group.part} style={{ gap: 8 }}>
          <Text variant="label" color={colors.muted}>
            {dayPartLabel(group.part)}
          </Text>
          <View
            accessibilityRole="radiogroup"
            accessibilityLabel={dayPartTimesLabel(group.part)}
            style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}
          >
            {group.slots.map((s) => {
              const on = selected === s.starts_at;
              return (
                <PressableScale
                  key={s.starts_at}
                  onPress={() => onSelect(s.starts_at)}
                  accessibilityRole="radio"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={to12h(s.time_label)}
                  testID="booking-slot"
                  pressedScale={0.93}
                  style={{
                    width: '31.5%',
                    minHeight: 46,
                    paddingHorizontal: 4,
                    paddingVertical: 4,
                    borderRadius: 16,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: on ? colors.ink : '#FFFFFF',
                    borderWidth: on ? 0 : 1,
                    borderColor: colors.line,
                  }}
                >
                  <Text variant="bodyMedium" color={on ? '#FFFFFF' : colors.ink} maxFontSizeMultiplier={1.5} align="center">
                    {to12h(s.time_label)}
                  </Text>
                </PressableScale>
              );
            })}
          </View>
        </View>
      ))}
    </View>
  );
}

export function EmptyNote({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <View style={{ alignItems: 'center', gap: 8, paddingVertical: 22, paddingHorizontal: 12 }}>
      <Text variant="subheading" align="center">
        {title}
      </Text>
      <Text variant="body" color={colors.muted} align="center">
        {body}
      </Text>
      {action}
    </View>
  );
}
