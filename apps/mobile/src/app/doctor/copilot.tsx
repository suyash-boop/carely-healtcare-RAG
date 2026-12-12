import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, Share, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/icons/icon';
import { PILL_TAB_BAR_SPACE } from '@/components/navigation/pill-tab-bar';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { MeshBackground } from '@/components/ui/mesh-background';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import {
  MESSAGES_HREF,
  sortEscalations,
  useCopilotInbox,
  useEscalations,
  useHandover,
  type Escalation,
} from '@/features/copilot/api';
import { CopilotUnavailableNote, EscalationRow } from '@/features/copilot/components';
import { EmptyNote, ErrorNote, SectionTitle } from '@/features/visits/components';
import { colors, fonts, gradients, shadows } from '@/theme/tokens';

export default function DoctorCopilot() {
  const insets = useSafeAreaInsets();
  const inbox = useCopilotInbox();
  const [showHandled, setShowHandled] = useState(false);
  const all = useEscalations(true, showHandled);

  const data = inbox.data;
  const open = data?.escalations ?? [];
  const list: Escalation[] = sortEscalations(showHandled && all.data ? all.data : open);
  const emergencies = open.filter((e) => e.kind === 'emergency').length;

  return (
    <View style={{ flex: 1 }}>
      <MeshBackground variant="clinic" />
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={inbox.isRefetching}
            onRefresh={() => {
              void inbox.refetch();
              if (showHandled) void all.refetch();
            }}
          />
        }
        contentContainerStyle={{
          paddingTop: insets.top + 18,
          paddingBottom: insets.bottom + PILL_TAB_BAR_SPACE,
          paddingHorizontal: 18,
          gap: 18,
        }}
      >
        <Header available={data?.status.available} />

        {data && !data.status.available ? <CopilotUnavailableNote reason={data.status.reason} code={data.status.code} /> : null}

        {inbox.isPending ? (
          <ActivityIndicator color={colors.violet} style={{ marginTop: 20 }} />
        ) : inbox.isError ? (
          <EmptyNote
            title="Couldn't load the copilot"
            body={inbox.error.message}
            action={<Button title="Try again" variant="secondary" size="md" onPress={() => inbox.refetch()} />}
          />
        ) : (
          <>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <MessagesTile unread={data?.unread_threads ?? 0} />
              <HandoverTile available={data?.status.available ?? false} />
            </View>

            <View style={{ gap: 10 }}>
              <SectionTitle
                right={
                  <Chip
                    label={showHandled ? 'Hide handled' : 'Show handled'}
                    tone={showHandled ? 'ai' : 'neutral'}
                    selected={showHandled}
                    onPress={() => setShowHandled((x) => !x)}
                  />
                }
              >
                {open.length ? `Needs you (${open.length})` : 'Needs you'}
              </SectionTitle>
              {emergencies ? (
                <Text variant="caption" color={colors.urgent} style={{ marginTop: -4 }}>
                  {emergencies === 1 ? '1 emergency from a patient’s chat' : `${emergencies} emergencies from patients’ chats`}
                </Text>
              ) : null}
              {showHandled && all.isPending ? <ActivityIndicator color={colors.violet} /> : null}
              {list.length === 0 ? (
                <View style={[{ backgroundColor: 'rgba(255,255,255,0.9)', borderRadius: 24 }, shadows.soft]}>
                  <EmptyNote
                    title="All clear"
                    body="When a patient’s chat with the assistant needs a doctor (an emergency, a request for you, or a question it couldn’t answer), it lands here."
                  />
                </View>
              ) : (
                list.map((e, i) => (
                  <Animated.View key={e.id} entering={FadeInDown.delay(Math.min(i, 6) * 50).duration(260)}>
                    <EscalationRow
                      escalation={e}
                      onPress={() => router.push({ pathname: '/clinic/alert/[id]', params: { id: e.id } })}
                    />
                  </Animated.View>
                ))
              )}
            </View>

            <ElsewhereCard />
          </>
        )}
      </ScrollView>
    </View>
  );
}

/** The deeper violet used where white text sits on the AI colour. */
const AI_DEEP = ['#8E7BFA', '#6A4BF0', '#5A3FD6'] as const;

function Header({ available }: { available: boolean | undefined }) {
  const day = new Date().toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  const state = available == null ? 'Checking…' : available ? 'Ready' : 'Paused';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="caption">{day}</Text>
        <Text variant="display" accessibilityRole="header">
          Copilot
        </Text>
        <Text variant="body" color={colors.muted}>
          Checked, cited help with your patients. Nothing reaches a patient until you sign it.
        </Text>
      </View>
      <View style={{ alignItems: 'center', gap: 8 }}>
        <View style={[{ width: 64, height: 64, borderRadius: 32 }, shadows.violet]}>
          <LinearGradient
            colors={[...AI_DEEP]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={{ flex: 1, borderRadius: 32, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#FFFFFF' }}
          >
            <Icon name="sparkleDuo" size={30} color="#FFFFFF" />
          </LinearGradient>
        </View>
        <View
          accessible
          accessibilityLabel={`Copilot ${state}`}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, height: 24, borderRadius: 12, backgroundColor: '#FFFFFF' }}
        >
          <View
            style={{
              width: 7,
              height: 7,
              borderRadius: 4,
              backgroundColor: available == null ? colors.subtle : available ? colors.mint : colors.today,
            }}
          />
          <Text variant="caption" color={colors.ink} style={{ fontFamily: fonts.semibold, fontSize: 11.5 }}>
            {state}
          </Text>
        </View>
      </View>
    </View>
  );
}

const TILE = { flex: 1, minHeight: 148, borderRadius: 26, padding: 16, justifyContent: 'space-between' } as const;

function MessagesTile({ unread }: { unread: number }) {
  return (
    <PressableScale
      onPress={() => router.push(MESSAGES_HREF)}
      accessibilityRole="button"
      accessibilityLabel={unread ? `Messages, ${unread} unread` : 'Messages, all caught up'}
      style={[TILE, { backgroundColor: '#FFFFFF' }, shadows.soft]}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <LinearGradient
          colors={[...gradients.blue]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={{ width: 46, height: 46, borderRadius: 16, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name="chat" size={22} color="#FFFFFF" />
        </LinearGradient>
        {/* #D92D5B: the app's pink, deepened so the white count on it passes WCAG AA. */}
        {unread ? (
          <View style={{ minWidth: 28, height: 28, borderRadius: 14, paddingHorizontal: 8, backgroundColor: '#D92D5B', alignItems: 'center', justifyContent: 'center' }}>
            <Text variant="label" color="#FFFFFF" maxFontSizeMultiplier={1.3} style={{ fontFamily: fonts.bold }}>
              {unread}
            </Text>
          </View>
        ) : null}
      </View>
      <View>
        <Text variant="subheading">Messages</Text>
        <Text variant="caption">{unread ? `${unread} waiting for a reply` : 'All caught up'}</Text>
      </View>
    </PressableScale>
  );
}

function HandoverTile({ available }: { available: boolean }) {
  const handover = useHandover();
  const [open, setOpen] = useState(false);
  const draft = handover.data;
  const failed = handover.error;
  const busy = handover.isPending;

  const press = () => {
    if (draft) setOpen(true);
    else handover.mutate(undefined, { onSuccess: () => setOpen(true) });
  };

  return (
    <>
      <PressableScale
        onPress={press}
        disabled={busy || (!available && !draft)}
        accessibilityRole="button"
        accessibilityLabel={
          draft ? 'Shift handover, open the draft' : failed ? `Shift handover: ${failed.message}` : 'Shift handover, draft it from today'
        }
        accessibilityState={{ busy, disabled: !available && !draft }}
        style={[{ flex: 1, borderRadius: 26, opacity: !available && !draft ? 0.55 : 1 }, shadows.violet]}
      >
        <LinearGradient colors={[...AI_DEEP]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[TILE, { overflow: 'hidden' }]}>
          <View style={{ position: 'absolute', width: 120, height: 120, borderRadius: 60, right: -40, top: -50, backgroundColor: 'rgba(255,255,255,0.14)' }} />
          <View
            style={{
              width: 46,
              height: 46,
              borderRadius: 16,
              backgroundColor: 'rgba(255,255,255,0.2)',
              borderWidth: 1,
              borderColor: 'rgba(255,255,255,0.45)',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            {busy ? <ActivityIndicator color="#FFFFFF" /> : <Icon name="users" size={22} color="#FFFFFF" />}
          </View>
          <View>
            <Text variant="subheading" color="#FFFFFF">
              Shift handover
            </Text>
            <Text variant="caption" color="rgba(255,255,255,0.9)" numberOfLines={3}>
              {busy
                ? 'Going through today…'
                : failed && !draft
                  ? failed.message
                  : draft
                    ? 'Draft ready to check'
                    : 'Draft it from today'}
            </Text>
          </View>
        </LinearGradient>
      </PressableScale>

      <Sheet visible={open && draft != null} onClose={() => setOpen(false)} title="Shift handover">
        {draft ? (
          <View style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Chip label="Drafted by the copilot" tone="ai" icon={<Icon name="sparkle" size={12} color={colors['violet-deep']} />} />
            </View>
            <ScrollView style={{ maxHeight: 380 }}>
              <View style={{ backgroundColor: '#F6F4FF', borderRadius: 18, padding: 14, borderLeftWidth: 3, borderLeftColor: colors.violet }}>
                <Text variant="body" selectable style={{ lineHeight: 23 }}>
                  {draft.text}
                </Text>
              </View>
            </ScrollView>
            <Text variant="caption">Made from today’s queue, results waiting for review and open alerts. Check it before you hand over.</Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button
                title="Share"
                variant="secondary"
                size="md"
                style={{ flex: 1 }}
                icon={<Icon name="arrowUpRight" size={16} color={colors.ink} />}
                accessibilityHint="Opens the share sheet, where you can copy the text"
                onPress={() => void Share.share({ message: draft.text })}
              />
              <Button
                title="Draft again"
                variant="secondary"
                size="md"
                style={{ flex: 1 }}
                loading={busy}
                icon={<Icon name="refresh" size={16} color={colors.ink} />}
                onPress={() => handover.mutate()}
              />
            </View>
            {failed ? <ErrorNote message={failed.message} /> : null}
          </View>
        ) : null}
      </Sheet>
    </>
  );
}

const ELSEWHERE: { icon: IconName; title: string; body: string; tint: string; ink: string }[] = [
  { icon: 'records', title: 'Patient summaries', body: 'On each patient’s screen, every point linked to the record.', tint: colors['violet-soft'], ink: colors['violet-deep'] },
  { icon: 'rx', title: 'Prescription check', body: 'Allergies, interactions and doses, before you sign.', tint: colors['urgent-soft'], ink: colors.urgent },
  { icon: 'note', title: 'Visit write-ups', body: 'Diagnosis and advice drafted in the visit, for you to edit.', tint: colors['mint-soft'], ink: colors['mint-deep'] },
];

function ElsewhereCard() {
  return (
    <View style={[{ backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: 26, padding: 16, gap: 14 }, shadows.soft]}>
      <Text variant="subheading">Also helping in your day</Text>
      {ELSEWHERE.map((x) => (
        <View key={x.title} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }} accessible accessibilityLabel={`${x.title}: ${x.body}`}>
          <View style={{ width: 40, height: 40, borderRadius: 14, backgroundColor: x.tint, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={x.icon} size={19} color={x.ink} />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="label" color={colors.ink} style={{ fontFamily: fonts.semibold }}>
              {x.title}
            </Text>
            <Text variant="caption">{x.body}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}
