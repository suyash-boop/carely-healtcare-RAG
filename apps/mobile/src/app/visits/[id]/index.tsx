import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';

import { Icon, type IconName } from '@/components/icons/icon';
import { LoadingScreen } from '@/components/layout/loading-screen';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { VisitSummaryCard } from '@/features/records/visit-summary';
import { useAppointment, useCancel, type Appointment } from '@/features/visits/api';
import { ErrorNote, StackScreen, VisitTicket } from '@/features/visits/components';
import { relativeDay, STATUS_LABEL, to12h, VISIT_TYPE_LABEL } from '@/features/visits/format';
import { NOTICE_TEXT, useVisitNotices } from '@/features/visits/notice';
import { colors } from '@/theme/tokens';

export default function VisitDetails() {
  const { id, booked } = useLocalSearchParams<{ id: string; booked?: string }>();
  const appointment = useAppointment(id);
  if (!appointment.data) return <LoadingScreen />;
  return <Details appointment={appointment.data} fromBooking={booked === '1'} />;
}

function DetailRow({ icon, label, value }: { icon: IconName; label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
      <View
        style={{
          width: 38,
          height: 38,
          borderRadius: 19,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.tile,
        }}
      >
        <Icon name={icon} size={18} color={colors['ink-soft']} />
      </View>
      <View style={{ flex: 1, gap: 2, paddingTop: 1 }}>
        <Text variant="caption">{label}</Text>
        <Text variant="bodyMedium">{value}</Text>
      </View>
    </View>
  );
}

/** The server sends a reminder only for visits more than a day away (sooner ones get just the confirmation). */
function remindsLater(startsAt: string): boolean {
  return new Date(startsAt).getTime() - Date.now() > 24 * 60 * 60 * 1000;
}

const CANCEL_REASONS = [
  { value: 'Feeling better', label: 'Feeling better' },
  { value: "Can't make it", label: "Can't make it" },
  { value: 'Booked by mistake', label: 'Booked by mistake' },
  { value: 'Seeing someone else', label: 'Seeing someone else' },
];

/** fromBooking: opened straight after booking, so Back goes to the visits list, not the booking flow. */
function Details({ appointment: a, fromBooking }: { appointment: Appointment; fromBooking: boolean }) {
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState<string | null>(null);
  const cancel = useCancel(a.id);
  const notice = useVisitNotices((s) => s.notices[a.id]);
  const clearNotice = useVisitNotices((s) => s.clear);
  const setNotice = useVisitNotices((s) => s.set);
  const place = [a.doctor.department, a.doctor.hospital].filter(Boolean).join(', ');

  // The banner is for this visit only once: drop it when the screen goes away.
  useEffect(() => () => clearNotice(a.id), [a.id, clearNotice]);

  const title =
    a.status === 'booked'
      ? notice === 'booked'
        ? 'You’re booked'
        : 'Your visit'
      : `${STATUS_LABEL[a.status]} visit`;

  return (
    <StackScreen
      title={title}
      onBack={fromBooking ? () => router.replace('/patient/visits') : undefined}
      footer={
        a.can_change ? (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button
              title="Cancel visit"
              variant="secondary"
              style={{ flex: 1 }}
              onPress={() => setCancelOpen(true)}
            />
            <Button
              title="Reschedule"
              style={{ flex: 1 }}
              onPress={() => router.push({ pathname: '/visits/[id]/reschedule', params: { id: a.id } })}
            />
          </View>
        ) : a.status === 'cancelled' ? (
          <Button
            title="Book again"
            fullWidth
            onPress={() => router.push({ pathname: '/visits/book/[doctorId]', params: { doctorId: a.doctor.id } })}
          />
        ) : undefined
      }
    >
      {notice ? (
        <Animated.View
          key={notice}
          entering={FadeInDown.springify().damping(18)}
          style={{
            flexDirection: 'row',
            gap: 10,
            alignItems: 'center',
            backgroundColor: notice === 'cancelled' ? colors.tile : colors['mint-soft'],
            borderRadius: 18,
            padding: 12,
          }}
          accessibilityLiveRegion="polite"
        >
          <View
            style={{
              width: 30,
              height: 30,
              borderRadius: 15,
              backgroundColor: notice === 'cancelled' ? colors['ink-soft'] : colors.mint,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="check" size={16} color="#FFFFFF" strokeWidth={2.6} />
          </View>
          <Text
            variant="label"
            color={notice === 'cancelled' ? colors['ink-soft'] : colors['mint-deep']}
            style={{ flex: 1 }}
          >
            {notice === 'booked' && !remindsLater(a.starts_at) ? NOTICE_TEXT.bookedSoon : NOTICE_TEXT[notice]}
          </Text>
        </Animated.View>
      ) : null}

      <VisitTicket appointment={a} />

      <Card radius={26} padding={16} style={{ gap: 16 }}>
        <DetailRow
          icon="calendar"
          label="When"
          value={`${a.date_label}, ${to12h(a.time_label)}${a.status === 'booked' ? ` (${relativeDay(a.starts_at).toLowerCase()})` : ''}`}
        />
        <DetailRow
          icon={a.consultation_type === 'video' ? 'video' : 'location'}
          label={VISIT_TYPE_LABEL[a.consultation_type]}
          value={
            a.consultation_type === 'video'
              ? a.status === 'booked'
                ? 'The doctor will call you in the app at this time.'
                : 'From home, on your phone'
              : place || 'At the clinic'
          }
        />
        {a.reason ? <DetailRow icon="document" label="Reason" value={a.reason} /> : null}
        {a.status === 'cancelled' && a.cancel_reason ? (
          <DetailRow icon="close" label="Why it was cancelled" value={a.cancel_reason} />
        ) : null}
      </Card>

      {a.status === 'completed' ? <VisitSummaryCard appointmentId={a.id} doctorName={a.doctor.full_name} /> : null}

      <Sheet visible={cancelOpen} onClose={() => setCancelOpen(false)} title="Cancel this visit?">
        <Text variant="body" color={colors.muted}>
          {a.doctor.full_name}, {a.date_label} at {to12h(a.time_label)}. The time goes back on the doctor’s list.
        </Text>
        <ChoiceChips label="Reason (optional)" choices={CANCEL_REASONS} value={reason} onChange={setReason} />
        <ErrorNote message={cancel.error?.message} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button title="Keep visit" variant="secondary" style={{ flex: 1 }} onPress={() => setCancelOpen(false)} />
          <Button
            title="Cancel visit"
            style={{ flex: 1, backgroundColor: colors.urgent }}
            loading={cancel.isPending}
            onPress={() =>
              cancel.mutate(reason, {
                onSuccess: () => {
                  setCancelOpen(false);
                  setNotice(a.id, 'cancelled');
                },
              })
            }
          />
        </View>
      </Sheet>
    </StackScreen>
  );
}
