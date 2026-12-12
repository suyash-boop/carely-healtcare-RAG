import { FlashList } from '@shopify/flash-list';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icons/icon';
import { PILL_TAB_BAR_SPACE } from '@/components/navigation/pill-tab-bar';
import { Button } from '@/components/ui/button';
import { MeshBackground } from '@/components/ui/mesh-background';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { useDoctorToday, useMarkResultSeen, type QueueResult, type QueueVisit } from '@/features/clinical/api';
import { DayRail, openQueueVisit, QueueCard, ResultCard } from '@/features/clinical/components';
import { doctorShortName, greeting } from '@/features/clinical/format';
import { MESSAGES_HREF, useCopilotInbox } from '@/features/copilot/api';
import { EmptyNote, ErrorNote, SectionTitle } from '@/features/visits/components';
import { colors, fonts, gradients, shadows } from '@/theme/tokens';

/** Deeper than the app's pink so the white count on it is readable (WCAG AA). */
const BADGE_PINK = '#D92D5B';

type Tab = 'all' | 'urgent' | 'today' | 'week';

const ACTIVE = new Set(['upcoming', 'now', 'late', 'in_visit']);

/** One row of the list under the tabs. */
type Row =
  | { kind: 'title'; key: string; title: string }
  | { kind: 'result'; key: string; result: QueueResult }
  | { kind: 'visit'; key: string; visit: QueueVisit; showDate?: boolean }
  | { kind: 'empty'; key: string; title: string; body: string }
  | { kind: 'note'; key: string; text: string };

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

  const seenCount = groups.visits.filter((v) => v.phase === 'done').length;

  const rows = useMemo<Row[]>(() => {
    if (!data) return [];
    const out: Row[] = [];
    const showResults = (tab === 'all' || tab === 'urgent' ? groups.flagged : []).concat(
      tab === 'all' || tab === 'week' ? groups.routine : [],
    );
    const visit = (v: QueueVisit, showDate?: boolean): Row => ({ kind: 'visit', key: `v-${v.appointment_id}`, visit: v, showDate });
    if (showResults.length) {
      out.push({ kind: 'title', key: 't-results', title: 'Results to review' });
      for (const r of showResults) out.push({ kind: 'result', key: `r-${r.result_id}`, result: r });
    }
    if (tab === 'all' || tab === 'today') {
      out.push({ kind: 'title', key: 't-today', title: 'Today' });
      if (groups.active.length === 0 && groups.finished.length === 0) {
        out.push({ kind: 'empty', key: 'e-today', title: 'No patients booked today', body: 'Visits patients book with you show up here, in time order.' });
      }
      for (const v of groups.active) out.push(visit(v));
      if (groups.active.length === 0 && groups.finished.length > 0) {
        out.push({ kind: 'note', key: 'n-seen', text: 'Everyone booked today has been seen.' });
      }
      for (const v of groups.finished) out.push(visit(v));
    }
    if (tab === 'week') {
      out.push({ kind: 'title', key: 't-week', title: 'Rest of the week' });
      if (groups.week.length === 0) {
        out.push({ kind: 'empty', key: 'e-week', title: 'Nothing booked yet', body: 'Visits for the next six days appear here.' });
      }
      for (const v of groups.week) out.push(visit(v, true));
    }
    if (tab === 'urgent' && !groups.flagged.length) {
      out.push({ kind: 'empty', key: 'e-urgent', title: 'Nothing urgent', body: 'Results outside the typical range land here first.' });
    }
    return out;
  }, [data, tab, groups]);

  const renderRow = (item: Row) => {
    switch (item.kind) {
      case 'title':
        return <SectionTitle>{item.title}</SectionTitle>;
      case 'result':
        return <ResultCard result={item.result} onPress={setOpenResult} />;
      case 'visit':
        return <QueueCard visit={item.visit} showDate={item.showDate} onPress={openQueueVisit} />;
      case 'empty':
        return <EmptyNote title={item.title} body={item.body} />;
      case 'note':
        return (
          <Text variant="label" color={colors['mint-deep']}>
            {item.text}
          </Text>
        );
    }
  };

  const header = (
    <View style={{ gap: 18, paddingHorizontal: 18, paddingBottom: 8 }}>
      <View style={{ gap: 2 }}>
        <Text variant="label" color={colors.muted}>
          {greeting()}
          {data ? `, ${data.date_label}` : ''}
        </Text>
        <Text variant="display" accessibilityRole="header">
          {data ? doctorShortName(data.doctor_name) : 'Your day'}
        </Text>
      </View>

      <NeedsYou />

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
        </>
      )}
    </View>
  );

  return (
    <View style={{ flex: 1 }}>
      <MeshBackground variant="clinic" />
      <FlashList
        data={rows}
        keyExtractor={(r) => r.key}
        getItemType={(r) => r.kind}
        renderItem={({ item }) => (
          <View style={{ paddingHorizontal: 18, paddingTop: item.kind === 'title' ? 10 : 0, paddingBottom: 10 }}>{renderRow(item)}</View>
        )}
        ListHeaderComponent={header}
        refreshing={today.isRefetching}
        onRefresh={() => void today.refetch()}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: insets.top + 18, paddingBottom: insets.bottom + PILL_TAB_BAR_SPACE }}
      />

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

/**
 * Alerts from patients' chats and unread messages, above the day. Red when one is an
 * emergency, amber otherwise; tapping goes to the alert (if there's one) or the copilot.
 */
function NeedsYou() {
  const inbox = useCopilotInbox();
  const d = inbox.data;
  if (!d) return null;
  const alerts = d.escalations.filter((e) => e.status === 'open');
  const unread = d.unread_threads;
  if (!alerts.length && !unread) return null;
  const emergencies = alerts.filter((e) => e.kind === 'emergency').length;
  const asked = alerts.filter((e) => e.kind === 'asked_doctor').length;
  const other = alerts.length - emergencies - asked;
  const single = alerts.length === 1 ? alerts[0] : undefined;
  const openAlerts = () =>
    single ? router.push({ pathname: '/clinic/alert/[id]', params: { id: single.id } }) : router.push('/doctor/copilot');

  const parts = [
    emergencies ? `${emergencies} ${emergencies === 1 ? 'emergency' : 'emergencies'}` : null,
    asked ? `${asked} asked for you` : null,
    other ? `${other} the assistant couldn’t answer` : null,
  ].filter(Boolean) as string[];

  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      {alerts.length ? (
        <PressableScale
          onPress={openAlerts}
          accessibilityRole="button"
          accessibilityLabel={`Needs you: ${parts.join(', ')}. ${single ? `Open ${single.patient.full_name}'s alert` : 'Open the copilot'}`}
          style={[{ flex: 1.6, borderRadius: 24 }, emergencies ? shadows.raised : shadows.soft]}
        >
          <LinearGradient
            colors={emergencies ? [...gradients.emergency] : ['#FFF6E3', '#FFE7B8']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{ borderRadius: 24, padding: 14, gap: 6, minHeight: 92 }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View
                style={{
                  width: 30,
                  height: 30,
                  borderRadius: 15,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: emergencies ? 'rgba(255,255,255,0.22)' : '#FFFFFF',
                }}
              >
                <Icon name="alert" size={15} color={emergencies ? '#FFFFFF' : colors.today} strokeWidth={2.3} />
              </View>
              <Text variant="label" color={emergencies ? '#FFFFFF' : colors.today} style={{ flex: 1, fontFamily: fonts.semibold }}>
                Needs you
              </Text>
              <Icon name="chevronRight" size={16} color={emergencies ? '#FFFFFF' : colors.today} />
            </View>
            <Text variant="subheading" color={emergencies ? '#FFFFFF' : colors.ink} numberOfLines={1}>
              {single ? single.patient.full_name : `${alerts.length} alerts from chats`}
            </Text>
            <Text variant="caption" color={emergencies ? 'rgba(255,255,255,0.9)' : colors.today} numberOfLines={2}>
              {single ? (single.detail ?? parts[0]) : parts.join(', ')}
            </Text>
          </LinearGradient>
        </PressableScale>
      ) : null}
      {unread ? (
        <PressableScale
          onPress={() => router.push(MESSAGES_HREF)}
          accessibilityRole="button"
          accessibilityLabel={`${unread} unread ${unread === 1 ? 'message' : 'messages'}. Open messages`}
          style={[{ flex: 1, backgroundColor: '#FFFFFF', borderRadius: 24, padding: 14, gap: 6, minHeight: 92 }, shadows.soft]}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: colors['blue-soft'], alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="chat" size={15} color={colors['blue-deep']} />
            </View>
            <View style={{ minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: BADGE_PINK, alignItems: 'center', justifyContent: 'center' }}>
              <Text variant="caption" color="#FFFFFF" maxFontSizeMultiplier={1.3} style={{ fontFamily: fonts.bold, fontSize: 11.5 }}>
                {unread}
              </Text>
            </View>
          </View>
          <Text variant="subheading">Messages</Text>
          <Text variant="caption" numberOfLines={1}>
            {unread === 1 ? '1 unread' : `${unread} unread`}
          </Text>
        </PressableScale>
      ) : null}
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
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      accessibilityRole="tablist"
      contentContainerStyle={{ gap: 8 }}
      style={{ marginHorizontal: -18 }}
    >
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
            hitSlop={{ top: 2, bottom: 2 }}
            style={[
              {
                minHeight: 40,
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
            {t.dot ? <View importantForAccessibility="no" style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.dot }} /> : null}
            <Text variant="label" color={on ? '#FFFFFF' : colors.ink} maxFontSizeMultiplier={1.4} style={{ fontFamily: fonts.semibold }}>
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
              <Text variant="caption" color={on ? '#FFFFFF' : colors.muted} maxFontSizeMultiplier={1.3} style={{ fontFamily: fonts.semibold, fontSize: 11.5 }}>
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
