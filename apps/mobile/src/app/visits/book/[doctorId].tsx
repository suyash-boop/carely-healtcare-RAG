import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { LoadingScreen } from '@/components/layout/loading-screen';
import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { useBook, useDoctor, useSlots, type ConsultationType, type DoctorCard } from '@/features/visits/api';
import { DoctorRow, ErrorNote, SectionTitle, StackScreen, TypePicker } from '@/features/visits/components';
import { to12h, visitTypeLabel } from '@/features/visits/format';
import { useVisitNotices } from '@/features/visits/notice';
import { TimePicker } from '@/features/visits/time-picker';
import { colors } from '@/theme/tokens';

export default function BookWithDoctor() {
  const { doctorId } = useLocalSearchParams<{ doctorId: string }>();
  const doctor = useDoctor(doctorId);
  if (!doctor.data) return <LoadingScreen />;
  return <BookForm doctor={doctor.data} />;
}

/** Step 2 of booking: kind of visit, day and time, an optional reason, then confirm. */
function BookForm({ doctor }: { doctor: DoctorCard }) {
  const { t } = useTranslation('visits');
  const offered = doctor.consultation_types as ConsultationType[];
  const [type, setType] = useState<ConsultationType>(offered[0] ?? 'in_person');
  const [startsAt, setStartsAt] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const book = useBook();
  const slots = useSlots(doctor.id);
  const setNotice = useVisitNotices((s) => s.set);

  const slot = slots.data?.days.flatMap((d) => d.slots.map((s) => ({ ...s, day: d.label }))).find((s) => s.starts_at === startsAt);

  const confirm = () => {
    if (!startsAt) return;
    book.mutate(
      { doctor_id: doctor.id, starts_at: startsAt, consultation_type: type, reason: reason.trim() || null },
      {
        onSuccess: (appt) => {
          setNotice(appt.id, 'booked');
          router.replace({ pathname: '/visits/[id]', params: { id: appt.id, booked: '1' } });
        },
        onError: () => void slots.refetch(),
      },
    );
  };

  return (
    <StackScreen
      title={t('pickTime')}
      footer={
        <>
          <ErrorNote message={book.error?.message} />
          {/* Wraps so the button drops below the summary when large text needs the room. */}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
            <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 120 }}>
              <Text variant="caption">{visitTypeLabel(type)}</Text>
              <Text variant="subheading" numberOfLines={2} color={slot ? colors.ink : colors.subtle}>
                {slot ? `${slot.day}, ${to12h(slot.time_label)}` : t('chooseTime')}
              </Text>
            </View>
            <Button
              title={t('confirmBooking')}
              onPress={confirm}
              disabled={!startsAt}
              loading={book.isPending}
              testID="booking-confirm"
            />
          </View>
        </>
      }
    >
      <DoctorRow doctor={doctor} />

      {offered.length > 1 ? (
        <View style={{ gap: 10 }}>
          <SectionTitle>{t('kindOfVisit')}</SectionTitle>
          <TypePicker
            offered={offered}
            value={type}
            onChange={setType}
            place={[doctor.department, doctor.hospital].filter(Boolean).join(', ')}
          />
        </View>
      ) : null}

      <TimePicker doctorId={doctor.id} value={startsAt} onChange={setStartsAt} />

      <TextField
        label={t('reasonLabel')}
        helper={t('reasonHelper')}
        placeholder={t('reasonPlaceholder')}
        value={reason}
        onChangeText={setReason}
        maxLength={300}
        testID="booking-reason"
      />
    </StackScreen>
  );
}
