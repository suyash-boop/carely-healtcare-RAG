import { FlashList } from '@shopify/flash-list';
import { useMemo, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PILL_TAB_BAR_SPACE } from '@/components/navigation/pill-tab-bar';
import { IconButton } from '@/components/ui/icon-button';
import { MeshBackground } from '@/components/ui/mesh-background';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Text } from '@/components/ui/text';
import { useDoctorSchedule, type ScheduleDay } from '@/features/clinical/api';
import { openQueueVisit, QueueCard } from '@/features/clinical/components';
import { EmptyNote } from '@/features/visits/components';
import { colors, fonts, shadows } from '@/theme/tokens';

function isoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function addDays(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return isoDate(new Date(y!, m! - 1, d! + n));
}

export default function DoctorSchedule() {
  const insets = useSafeAreaInsets();
  const todayIso = isoDate(new Date());
  const [start, setStart] = useState(todayIso);
  const [picked, setPicked] = useState(todayIso);
  const schedule = useDoctorSchedule(start);

  const days = useMemo(() => schedule.data?.days ?? [], [schedule.data]);
  const day = useMemo(() => days.find((d) => d.date === picked) ?? days[0], [days, picked]);
  const weekTotal = days.reduce((n, d) => n + d.visits.filter((v) => v.phase !== 'no_show').length, 0);

  const move = (n: number) => {
    const next = addDays(start, n);
    setStart(next);
    setPicked(next);
  };

  const header = (
    <View style={{ gap: 16, paddingHorizontal: 18, paddingBottom: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12 }}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text variant="title" accessibilityRole="header">
            Schedule
          </Text>
          <Text variant="body" color={colors.muted}>
            {schedule.data ? `${weekTotal} ${weekTotal === 1 ? 'visit' : 'visits'} in these 7 days` : ' '}
          </Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <IconButton icon="back" label="Previous week" size={42} onPress={() => move(-7)} />
          <IconButton icon="chevronRight" label="Next week" size={42} onPress={() => move(7)} />
        </View>
      </View>

      {schedule.isPending ? (
        <ActivityIndicator color={colors.blue} style={{ marginTop: 30 }} />
      ) : schedule.isError ? (
        <EmptyNote title="Couldn't load your schedule" body={schedule.error.message} />
      ) : (
        <>
          <WeekStrip days={days} picked={day?.date ?? picked} today={todayIso} onPick={setPicked} />
          {day ? (
            <View style={{ gap: 2 }}>
              <Text variant="heading" accessibilityRole="header">
                {day.date === todayIso ? `Today, ${day.label}` : day.label}
              </Text>
              <Text variant="caption">{day.hours_label ? `Clinic hours ${day.hours_label}` : 'No clinic hours this day'}</Text>
            </View>
          ) : null}
        </>
      )}
    </View>
  );

  return (
    <View style={{ flex: 1 }}>
      <MeshBackground variant="clinic" />
      <FlashList
        data={day?.visits ?? []}
        keyExtractor={(v) => v.appointment_id}
        renderItem={({ item }) => (
          <View style={{ paddingHorizontal: 18, paddingBottom: 10 }}>
            <QueueCard visit={item} onPress={openQueueVisit} />
          </View>
        )}
        ListHeaderComponent={header}
        ListEmptyComponent={
          day ? (
            <View style={{ paddingHorizontal: 18 }}>
              <EmptyNote
                title={day.hours_label ? 'No visits booked' : 'Day off'}
                body={day.hours_label ? 'Free times are open for patients to book.' : 'Patients can’t book you on this day.'}
              />
            </View>
          ) : null
        }
        refreshing={schedule.isRefetching}
        onRefresh={() => void schedule.refetch()}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: insets.top + 18, paddingBottom: insets.bottom + PILL_TAB_BAR_SPACE }}
      />
    </View>
  );
}

function WeekStrip({ days, picked, today, onPick }: { days: ScheduleDay[]; picked: string; today: string; onPick: (d: string) => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 6 }}>
      {days.map((d) => {
        const on = d.date === picked;
        const count = d.visits.length;
        const off = !d.hours_label;
        return (
          <PressableScale
            key={d.date}
            onPress={() => onPick(d.date)}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${d.label}, ${count} ${count === 1 ? 'visit' : 'visits'}${off ? ', no clinic' : ''}`}
            hitSlop={{ top: 2, bottom: 2 }}
            style={[
              {
                flex: 1,
                borderRadius: 18,
                paddingVertical: 10,
                alignItems: 'center',
                gap: 4,
                backgroundColor: on ? colors.ink : off ? 'rgba(255,255,255,0.5)' : '#FFFFFF',
              },
              on ? shadows.raised : off ? null : shadows.soft,
            ]}
          >
            {/* Seven days share one row: the text grows only a little with large system text. */}
            <Text variant="caption" color={on ? 'rgba(255,255,255,0.75)' : colors.subtle} maxFontSizeMultiplier={1.3} style={{ fontSize: 11.5 }}>
              {d.weekday}
            </Text>
            <Text variant="subheading" color={on ? '#FFFFFF' : off ? colors.subtle : colors.ink} maxFontSizeMultiplier={1.3} style={{ fontFamily: fonts.semibold }}>
              {d.day}
            </Text>
            <View style={{ flexDirection: 'row', gap: 2, height: 6 }} importantForAccessibility="no-hide-descendants">
              {Array.from({ length: Math.min(count, 4) }, (_, i) => (
                <View key={i} style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: on ? '#FFFFFF' : colors.blue }} />
              ))}
            </View>
            {d.date === today ? (
              <View style={{ position: 'absolute', top: 6, right: 6, width: 6, height: 6, borderRadius: 3, backgroundColor: '#E09B1A' }} />
            ) : null}
          </PressableScale>
        );
      })}
    </View>
  );
}
