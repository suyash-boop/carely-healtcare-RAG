import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { LoadingScreen } from '@/components/layout/loading-screen';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Text } from '@/components/ui/text';
import { useAppointment, useReschedule, useSlots, type Appointment } from '@/features/visits/api';
import { ErrorNote, StackScreen } from '@/features/visits/components';
import { to12h } from '@/features/visits/format';
import { useVisitNotices } from '@/features/visits/notice';
import { TimePicker } from '@/features/visits/time-picker';
import { colors } from '@/theme/tokens';

export default function RescheduleVisit() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const appointment = useAppointment(id);
  if (!appointment.data) return <LoadingScreen />;
  return <Reschedule appointment={appointment.data} />;
}

function Reschedule({ appointment: a }: { appointment: Appointment }) {
  const { t } = useTranslation('visits');
  const [startsAt, setStartsAt] = useState<string | null>(null);
  const move = useReschedule(a.id);
  const slots = useSlots(a.doctor.id);
  const setNotice = useVisitNotices((s) => s.set);
  const slot = slots.data?.days
    .flatMap((d) => d.slots.map((s) => ({ ...s, day: d.label })))
    .find((s) => s.starts_at === startsAt);

  return (
    <StackScreen
      title={t('moveTitle')}
      subtitle={t('moveSubtitle', { name: a.doctor.full_name })}
      footer={
        <>
          <ErrorNote message={move.error?.message} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <Text variant="caption">{t('newTime')}</Text>
              <Text variant="subheading" numberOfLines={1} color={slot ? colors.ink : colors.subtle}>
                {slot ? `${slot.day}, ${to12h(slot.time_label)}` : t('chooseTime')}
              </Text>
            </View>
            <Button
              title={t('moveVisit')}
              disabled={!startsAt}
              loading={move.isPending}
              onPress={() =>
                startsAt &&
                move.mutate(startsAt, {
                  onSuccess: () => {
                    setNotice(a.id, 'moved');
                    router.back();
                  },
                  onError: () => void slots.refetch(),
                })
              }
            />
          </View>
        </>
      }
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <Text variant="label" color={colors.muted}>
          {t('now')}
        </Text>
        <Chip label={`${a.date_label}, ${to12h(a.time_label)}`} tone="week" size="md" />
      </View>
      <TimePicker doctorId={a.doctor.id} value={startsAt} onChange={setStartsAt} />
    </StackScreen>
  );
}
