import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PILL_TAB_BAR_SPACE } from '@/components/navigation/pill-tab-bar';
import { Button } from '@/components/ui/button';
import { MeshBackground } from '@/components/ui/mesh-background';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { useDoctorToday, useMarkResultSeen, type QueueResult } from '@/features/clinical/api';
import { DayRail, openQueueVisit, QueueCard, ResultCard } from '@/features/clinical/components';
import { doctorShortName, greeting } from '@/features/clinical/format';
import { EmptyNote, ErrorNote, SectionTitle } from '@/features/visits/components';
import { colors, fonts, shadows } from '@/theme/tokens';

type Tab = 'all' | 'urgent' | 'today' | 'week';

const ACTIVE = new Set(['upcoming', 'now', 'late', 'in_visit']);

export default function DoctorQueue() {
  const insets = useSafeAreaInsets();
  const today = useDoctorToday();
  const [tab, setTab] = useState<Tab>('all');
  const [openResult, setOpenResult] = useState<QueueResult | null>(null);
  const seen = useMarkResultSeen();

  const data = today.data;
  const groups = useMemo(() => {
    const visits = data?.visits ?? [];
    const results = data?.results ?? [];
    const flagged = results.filter((r) => r.flag !== 'normal');
    const routine = results.filter((r) => r.flag === 'normal');
    const active = visits.filter((v) => ACTIVE.has(v.phase));
    const finished = visits.filter((v) => !ACTIVE.has(v.phase));
    return { visits, active, finished, flagged, routine, week: data?.week ?? [] };
  }, [data]);

  const counts: Record<Tab, number> = {
    all: groups.active.length + groups.flagged.length + groups.routine.length,
    urgent: groups.flagged.length,
    today: groups.active.length,
    week: groups.week.length + groups.routine.length,
  };

  const showResults = (tab === 'all' || tab === 'urgent' ? groups.flagged : []).concat(
    tab === 'all' || tab === 'week' ? groups.routine : [],
  );
  const showToday = tab === 'all' || tab === 'today';
  const showWeek = tab === 'week';

  const seenCount = groups.visits.filter((v) => v.phase === 'done').length;

  return (
    <View style={{ flex: 1 }}>
      <MeshBackground variant="clinic" />
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={today.isRefetching} onRefresh={() => void today.refetch()} />}
        contentContainerStyle={{
          paddingTop: insets.top + 18,
          paddingBottom: insets.bottom + PILL_TAB_BAR_SPACE,
          paddingHorizontal: 18,
          gap: 18,
        }}
      >
        <View style={{ gap: 2 }}>
          <Text variant="label" color={colors.muted}>
            {greeting()}
            {data ? `, ${data.date_label}` : ''}
          </Text>
          <Text variant="display" accessibilityRole="header">
            {data ? doctorShortName(data.doctor_name) : 'Your day'}
          </Text>
        </View>

        {today.isPending ? (
          <ActivityIndicator color={colors.blue} style={{ marginTop: 40 }} />
        ) : today.isError ? (
          <EmptyNote
            title="Couldn't load your day"
            body={today.error.message}
            action={<Button title="Try again" variant="secondary" size="md" onPress={() => today.refetch()} />}
          />
        ) : (
          <>
            <View style={[{ backgroundColor: '#FFFFFF', borderRadius: 28, padding: 16, gap: 16 }, shadows.card]}>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Stat value={groups.visits.length} label={groups.visits.length === 1 ? 'patient today' : 'patients today'} />
                <Stat value={seenCount} label="seen" />
                <Stat
                  value={groups.flagged.length + groups.routine.length}
                  label={groups.flagged.length + groups.routine.length === 1 ? 'result to review' : 'results to review'}
                  alert={groups.flagged.length > 0}
                />
              </View>
              {groups.visits.length ? (
                <DayRail visits={groups.visits} />
              ) : (
                <Text variant="caption">
                  {data?.hours_label ? `Clinic hours today: ${data.hours_label}. No one has booked yet.` : 'No clinic hours today.'}
                </Text>
              )}
            </View>

            <UrgencyTabs value={tab} onChange={setTab} counts={counts} />

            {showResults.length ? (
              <View style={{ gap: 10 }}>
                <SectionTitle>Results to review</SectionTitle>
                {showResults.map((r) => (
                  <ResultCard key={r.result_id} result={r} onPress={() => setOpenResult(r)} />
                ))}
              </View>
            ) : null}

            {showToday ? (
              <View style={{ gap: 10 }}>
                <SectionTitle>Today</SectionTitle>
                {groups.active.length === 0 && groups.finished.length === 0 ? (
                  <EmptyNote title="No patients booked today" body="Visits patients book with you show up here, in time order." />
                ) : null}
                {groups.active.map((v) => (
                  <QueueCard key={v.appointment_id} visit={v} onPress={() => openQueueVisit(v)} />
                ))}
                {groups.active.length === 0 && groups.finished.length > 0 ? (
                  <Text variant="label" color={colors['mint-deep']}>
                    Everyone booked today has been seen.
                  </Text>
                ) : null}
                {groups.finished.map((v) => (
                  <QueueCard key={v.appointment_id} visit={v} onPress={() => openQueueVisit(v)} />
                ))}
              </View>
            ) : null}

            {showWeek ? (
              <View style={{ gap: 10 }}>
                <SectionTitle>Rest of the week</SectionTitle>
                {groups.week.length === 0 ? (
                  <EmptyNote title="Nothing booked yet" body="Visits for the next six days appear here." />
                ) : (
                  groups.week.map((v) => <QueueCard key={v.appointment_id} visit={v} showDate onPress={() => openQueueVisit(v)} />)
                )}
              </View>
            ) : null}

            {tab === 'urgent' && !groups.flagged.length ? (
              <EmptyNote title="Nothing urgent" body="Results outside the typical range land here first." />
            ) : null}
          </>
        )}
      </ScrollView>

      <Sheet visible={openResult != null} onClose={() => setOpenResult(null)} title="New result">
        {openResult ? (
          <View style={{ gap: 14 }}>
            <ResultCard result={openResult} onPress={() => undefined} />
            <ErrorNote message={seen.error?.message} />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button
                title="Open patient"
                variant="secondary"
                style={{ flex: 1 }}
                onPress={() => {
                  const id = openResult.patient.id;
                  setOpenResult(null);
                  router.push({ pathname: '/clinic/patient/[id]', params: { id } });
                }}
              />
              <Button
                title="Mark as seen"
                style={{ flex: 1 }}
                loading={seen.isPending}
                onPress={() => seen.mutate(openResult.result_id, { onSuccess: () => setOpenResult(null) })}
              />
            </View>
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}

function Stat({ value, label, alert }: { value: number; label: string; alert?: boolean }) {
  return (
    <View
      accessible
      accessibilityLabel={`${value} ${label}`}
      style={{
        flex: 1,
        borderRadius: 18,
        padding: 12,
        backgroundColor: alert ? colors['urgent-soft'] : '#F3F6FB',
        gap: 2,
      }}
    >
      <Text variant="number" color={alert ? colors.urgent : colors.ink}>
        {value}
      </Text>
      <Text variant="caption" color={alert ? colors.urgent : colors.muted} numberOfLines={2}>
        {label}
      </Text>
    </View>
  );
}

const TABS: { value: Tab; label: string; dot?: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'urgent', label: 'Urgent', dot: colors.urgent },
  { value: 'today', label: 'Today', dot: '#E09B1A' },
  { value: 'week', label: 'This week', dot: colors.week },
];

/** Urgency tabs: the colours are the clinical urgency colours, used nowhere else. */
function UrgencyTabs({ value, onChange, counts }: { value: Tab; onChange: (t: Tab) => void; counts: Record<Tab, number> }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ marginHorizontal: -18 }}>
      <View style={{ width: 10 }} />
      {TABS.map((t) => {
        const on = t.value === value;
        return (
          <PressableScale
            key={t.value}
            onPress={() => onChange(t.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${t.label}, ${counts[t.value]}`}
            style={[
              {
                height: 40,
                paddingHorizontal: 14,
                borderRadius: 20,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 8,
                backgroundColor: on ? colors.ink : '#FFFFFF',
              },
              on ? shadows.raised : shadows.soft,
            ]}
          >
            {t.dot ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.dot }} /> : null}
            <Text variant="label" color={on ? '#FFFFFF' : colors.ink} style={{ fontFamily: fonts.semibold }}>
              {t.label}
            </Text>
            <View
              style={{
                minWidth: 22,
                height: 22,
                borderRadius: 11,
                paddingHorizontal: 6,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: on ? 'rgba(255,255,255,0.18)' : '#F2F4F7',
              }}
            >
              <Text variant="caption" color={on ? '#FFFFFF' : colors.muted} style={{ fontFamily: fonts.semibold, fontSize: 11.5 }}>
                {counts[t.value]}
              </Text>
            </View>
          </PressableScale>
        );
      })}
      <View style={{ width: 10 }} />
    </ScrollView>
  );
}
