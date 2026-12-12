import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';
import Animated, { Easing, FadeInDown } from 'react-native-reanimated';

import { Icon, type IconName } from '@/components/icons/icon';
import { LoadingScreen } from '@/components/layout/loading-screen';
import { Button } from '@/components/ui/button';
import { Avatar } from '@/components/ui/avatar';
import { Card } from '@/components/ui/card';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { useMessageDoctor } from '@/features/messages/api';
import { VisitSummaryCard } from '@/features/records/visit-summary';
import { useAppointment, useCancel, type Appointment } from '@/features/visits/api';
import { ErrorNote, StackScreen, VisitTicket } from '@/features/visits/components';
import { relativeDay, to12h, visitTypeLabel } from '@/features/visits/format';
import { noticeText, useVisitNotices } from '@/features/visits/notice';
import en from '@/lib/i18n/locales/en/visits';
import { colors, fonts, shadows } from '@/theme/tokens';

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

/** "Message Dr …": opens (or starts) the conversation with this visit's doctor. */
function MessageDoctorCard({ doctorId, name }: { doctorId: string; name: string }) {
  const { t } = useTranslation('visits');
  const message = useMessageDoctor();
  return (
    <View style={{ gap: 8 }}>
      <PressableScale
        onPress={() => message.open(doctorId)}
        disabled={message.pending}
        accessibilityRole="button"
        accessibilityLabel={t('messageDoctor', { name })}
        accessibilityHint={t('messageDoctorBody')}
        accessibilityState={{ busy: message.pending }}
        style={[
          {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            padding: 12,
            paddingRight: 14,
            borderRadius: 24,
            backgroundColor: 'rgba(255,255,255,0.92)',
            borderWidth: 1,
            borderColor: 'rgba(61,126,240,0.18)',
          },
          shadows.soft,
        ]}
      >
        <Avatar name={name} size={46} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyMedium" numberOfLines={1} style={{ fontFamily: fonts.semibold }}>
            {t('messageDoctor', { name })}
          </Text>
          <Text variant="caption" numberOfLines={1}>
            {t('messageDoctorBody')}
          </Text>
        </View>
        <View
          style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors['blue-soft'], alignItems: 'center', justifyContent: 'center' }}
        >
          {message.pending ? (
            <ActivityIndicator size="small" color={colors['blue-deep']} />
          ) : (
            <Icon name="chat" size={19} color={colors['blue-deep']} />
          )}
        </View>
      </PressableScale>
      <ErrorNote message={message.error} />
    </View>
  );
}

/** The server sends a reminder only for visits more than a day away (sooner ones get just the confirmation). */
function remindsLater(startsAt: string): boolean {
  return new Date(startsAt).getTime() - Date.now() > 24 * 60 * 60 * 1000;
}

/** Saved in English, so the doctor reads the reason in English whatever the patient's language. */
const CANCEL_REASON_KEYS = ['better', 'cantMake', 'mistake', 'someoneElse'] as const;

/** fromBooking: opened straight after booking, so Back goes to the visits list, not the booking flow. */
function Details({ appointment: a, fromBooking }: { appointment: Appointment; fromBooking: boolean }) {
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState<string | null>(null);
  const cancel = useCancel(a.id);
  const notice = useVisitNotices((s) => s.notices[a.id]);
  const clearNotice = useVisitNotices((s) => s.clear);
  const setNotice = useVisitNotices((s) => s.set);
  const { t } = useTranslation('visits');
  const place = [a.doctor.department, a.doctor.hospital].filter(Boolean).join(', ');
  const cancelReasons = CANCEL_REASON_KEYS.map((k) => ({ value: en.cancelReasons[k] as string, label: t(`cancelReasons.${k}`) }));

  // The banner is for this visit only once: drop it when the screen goes away.
  useEffect(() => () => clearNotice(a.id), [a.id, clearNotice]);

  const title =
    a.status === 'booked'
      ? notice === 'booked'
        ? t('youreBooked')
        : t('yourVisit')
      : t(`statusTitle.${a.status}`);

  return (
    <StackScreen
      title={title}
      onBack={fromBooking ? () => router.replace('/patient/visits') : undefined}
      footer={
        a.can_change ? (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button
              title={t('cancelVisit')}
              variant="secondary"
              style={{ flex: 1 }}
              onPress={() => setCancelOpen(true)}
              testID="visit-cancel"
            />
            <Button
              title={t('reschedule')}
              style={{ flex: 1 }}
              onPress={() => router.push({ pathname: '/visits/[id]/reschedule', params: { id: a.id } })}
            />
          </View>
        ) : a.status === 'cancelled' ? (
          <Button
            title={t('bookAgain')}
            fullWidth
            onPress={() => router.push({ pathname: '/visits/book/[doctorId]', params: { doctorId: a.doctor.id } })}
          />
        ) : undefined
      }
    >
      {notice ? (
        <Animated.View
          key={notice}
          entering={FadeInDown.duration(260).easing(Easing.out(Easing.cubic))}
          style={{
            flexDirection: 'row',
            gap: 10,
            alignItems: 'center',
            backgroundColor: notice === 'cancelled' ? colors.tile : colors['mint-soft'],
            borderRadius: 18,
            padding: 12,
          }}
          accessibilityLiveRegion="polite"
          testID="visit-notice"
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
            {noticeText(notice === 'booked' && !remindsLater(a.starts_at) ? 'bookedSoon' : notice)}
          </Text>
        </Animated.View>
      ) : null}

      <VisitTicket appointment={a} />

      <Card radius={26} padding={16} style={{ gap: 16 }}>
        <DetailRow
          icon="calendar"
          label={t('when')}
          value={`${a.date_label}, ${to12h(a.time_label)}${a.status === 'booked' ? ` (${relativeDay(a.starts_at).toLowerCase()})` : ''}`}
        />
        <DetailRow
          icon={a.consultation_type === 'video' ? 'video' : 'location'}
          label={visitTypeLabel(a.consultation_type)}
          value={
            a.consultation_type === 'video'
              ? a.status === 'booked'
                ? t('videoBooked')
                : t('fromHome')
              : place || t('atClinic')
          }
        />
        {a.reason ? <DetailRow icon="document" label={t('reason')} value={a.reason} /> : null}
        {a.status === 'cancelled' && a.cancel_reason ? (
          <DetailRow icon="close" label={t('whyCancelled')} value={a.cancel_reason} />
        ) : null}
      </Card>

      {a.status !== 'cancelled' ? <MessageDoctorCard doctorId={a.doctor.id} name={a.doctor.full_name} /> : null}

      {a.status === 'completed' ? <VisitSummaryCard appointmentId={a.id} doctorName={a.doctor.full_name} /> : null}

      <Sheet visible={cancelOpen} onClose={() => setCancelOpen(false)} title={t('cancelTitle')}>
        <Text variant="body" color={colors.muted}>
          {t('cancelBody', { doctor: a.doctor.full_name, date: a.date_label, time: to12h(a.time_label) })}
        </Text>
        <ChoiceChips label={t('reasonOptional')} choices={cancelReasons} value={reason} onChange={setReason} />
        <ErrorNote message={cancel.error?.message} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button title={t('keepVisit')} variant="secondary" style={{ flex: 1 }} onPress={() => setCancelOpen(false)} />
          <Button
            title={t('cancelVisit')}
            style={{ flex: 1, backgroundColor: colors.urgent }}
            loading={cancel.isPending}
            testID="visit-cancel-confirm"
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
