import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { colors } from '@/theme/tokens';

import { useSlots } from './api';
import { DateStrip, EmptyNote, SectionTitle, SlotGrid } from './components';

type Props = {
  doctorId: string;
  /** The chosen slot's start (ISO), or null. */
  value: string | null;
  onChange: (startsAt: string | null) => void;
};

/** Day strip and time grid for one doctor. Opens on the first day with a free time. */
export function TimePicker({ doctorId, value, onChange }: Props) {
  const slots = useSlots(doctorId);
  const [chosenDay, setChosenDay] = useState<string | null>(null);

  if (slots.isPending) {
    return (
      <View style={{ paddingVertical: 30 }} accessibilityLabel="Loading free times">
        <ActivityIndicator color={colors.violet} />
      </View>
    );
  }
  if (slots.isError) {
    return (
      <EmptyNote
        title="Couldn't load free times"
        body={slots.error.message}
        action={<Button title="Try again" variant="secondary" size="md" onPress={() => slots.refetch()} />}
      />
    );
  }

  const days = slots.data.days;
  const firstFree = days.find((d) => d.slots.length)?.date ?? null;
  const day = days.find((d) => d.date === (chosenDay ?? firstFree));

  if (!firstFree) {
    return (
      <EmptyNote
        title="No free times in the next 2 weeks"
        body="Try another doctor in the same specialty, or check back later."
      />
    );
  }

  return (
    <View style={{ gap: 14 }}>
      <SectionTitle right={<Text variant="caption">{days.length} days shown</Text>}>Day</SectionTitle>
      <DateStrip
        days={days}
        selected={day?.date ?? null}
        onSelect={(d) => {
          setChosenDay(d);
          onChange(null);
        }}
      />
      <SectionTitle right={day ? <Text variant="caption">{day.label}</Text> : undefined}>Time</SectionTitle>
      {day ? <SlotGrid slots={day.slots} selected={value} onSelect={onChange} /> : null}
    </View>
  );
}
