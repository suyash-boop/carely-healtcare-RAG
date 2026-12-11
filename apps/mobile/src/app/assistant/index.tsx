import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, TextInput, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/icons/icon';
import { CareMascot } from '@/components/mascot/care-mascot';
import { IconButton } from '@/components/ui/icon-button';
import { MeshBackground } from '@/components/ui/mesh-background';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { useAssistantStatus, useChat, useChatSessions, useConfirmBooking, useFeedback } from '@/features/assistant/api';
import {
  AssistantMessage,
  EmergencyTakeover,
  PendingMessage,
  SourceSheet,
  UserBubble,
} from '@/features/assistant/components';
import type { ChatMessage } from '@/features/assistant/stream';
import { usePatientHome } from '@/features/visits/api';
import { ErrorNote } from '@/features/visits/components';
import { colors, fonts, gradients, shadows } from '@/theme/tokens';

const SUGGESTIONS: { icon: IconName; text: string; tint: string; ink: string }[] = [
  { icon: 'flask', text: 'Can I eat before my cholesterol test?', tint: '#E3F0FF', ink: colors['blue-deep'] },
  { icon: 'pill', text: 'What side effects should I watch for with my medicines?', tint: '#FFEDE3', ink: '#A6461A' },
  { icon: 'calendar', text: 'Book a visit with a diabetes doctor', tint: colors['mint-soft'], ink: colors['mint-deep'] },
  { icon: 'location', text: 'What are the visiting hours?', tint: '#FFF3D6', ink: colors.today },
];

type Emergency = { kind: string; title: string; steps: string[]; numbers: { label: string; number: string }[] };

export default function AssistantScreen() {
  const insets = useSafeAreaInsets();
  const { session } = useLocalSearchParams<{ session?: string }>();
  const [emergency, setEmergency] = useState<Emergency | null>(null);
  // An emergency takes over the screen the moment it arrives.
  const chat = useChat(session ?? null, setEmergency);
  const status = useAssistantStatus();
  const home = usePatientHome();
  const confirm = useConfirmBooking(chat.sessionId);
  const feedback = useFeedback(chat.sessionId);
  const [draft, setDraft] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [cite, setCite] = useState<{ message: ChatMessage; label: string } | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);

  const unavailable = status.data && !status.data.available ? status.data.reason : null;
  const empty = chat.messages.length === 0 && !chat.pending && !chat.loading;
  const busy = chat.pending != null;

  const submit = (text = draft) => {
    if (!text.trim() || busy || unavailable) return;
    setDraft('');
    void chat.send(text);
  };

  return (
    <View style={{ flex: 1 }}>
      <MeshBackground />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <IconButton icon="back" label="Back" size={44} onPress={() => (router.canGoBack() ? router.back() : router.replace('/patient/home'))} />
          <View style={{ flex: 1 }}>
            <Text variant="subheading" accessibilityRole="header">
              Care assistant
            </Text>
            <Text variant="caption" color={colors['violet-deep']}>
              Checked answers, with sources
            </Text>
          </View>
          <IconButton icon="clock" label="Past conversations" size={44} onPress={() => setHistoryOpen(true)} />
          <IconButton icon="plus" label="New conversation" size={44} onPress={chat.reset} />
        </View>

        <ScrollView
          ref={scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
          contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 18, gap: 14 }}
        >
          {chat.loading ? <ActivityIndicator color={colors.violet} style={{ marginTop: 40 }} /> : null}
          {empty ? (
            <Welcome name={home.data?.first_name ?? null} onPick={submit} consented={status.data?.consented ?? true} />
          ) : null}
          {chat.messages.map((m) =>
            m.role === 'user' ? (
              <UserBubble key={m.id} text={m.content} />
            ) : (
              <AssistantMessage
                key={m.id}
                message={m}
                onCite={(message, label) => setCite({ message, label })}
                onConfirm={(message) => confirm.mutate(message.id)}
                confirming={confirm.isPending && confirm.variables === m.id}
                onFeedback={(message, helpful) => feedback.mutate({ messageId: message.id, helpful })}
                onEmergency={setEmergency}
              />
            ),
          )}
          {chat.pending ? <PendingMessage pending={chat.pending} /> : null}
          <ErrorNote message={chat.error ?? confirm.error?.message} />
        </ScrollView>

        {unavailable ? (
          <View style={{ marginHorizontal: 16, marginBottom: 8, padding: 12, borderRadius: 16, backgroundColor: colors['today-soft'] }}>
            <Text variant="label" color={colors.today}>
              {unavailable}
            </Text>
          </View>
        ) : null}
        <Composer
          value={draft}
          onChange={setDraft}
          onSend={() => submit()}
          disabled={busy || unavailable != null}
          bottom={Math.max(insets.bottom, 12)}
        />
      </KeyboardAvoidingView>

      <SourceSheet message={cite?.message ?? null} label={cite?.label ?? null} onClose={() => setCite(null)} />
      <EmergencyTakeover emergency={emergency} onClose={() => setEmergency(null)} />
      <HistorySheet
        visible={historyOpen}
        onClose={() => setHistoryOpen(false)}
        onOpen={(id) => {
          setHistoryOpen(false);
          chat.open(id);
        }}
      />
    </View>
  );
}

function Welcome({ name, onPick, consented }: { name: string | null; onPick: (t: string) => void; consented: boolean }) {
  return (
    <View style={{ flex: 1, justifyContent: 'center', gap: 18 }}>
      <View style={{ alignItems: 'center', gap: 6 }}>
        <CareMascot size={128} />
        <Text variant="title" align="center">
          {name ? `Hi ${name}, what can I help with?` : 'What can I help with?'}
        </Text>
        <Text variant="body" color={colors.muted} align="center">
          Ask about your health, medicines or the hospital. I check every answer against trusted sources.
        </Text>
      </View>
      <View style={{ gap: 10 }}>
        {SUGGESTIONS.map((s) => (
          <PressableScale
            key={s.text}
            onPress={() => onPick(s.text)}
            accessibilityRole="button"
            accessibilityLabel={`Ask: ${s.text}`}
            style={[
              { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.82)' },
              shadows.soft,
            ]}
          >
            <View style={{ width: 38, height: 38, borderRadius: 13, backgroundColor: s.tint, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={s.icon} size={18} color={s.ink} />
            </View>
            <Text variant="label" color={colors.ink} style={{ flex: 1 }}>
              {s.text}
            </Text>
            <Icon name="arrowUpRight" size={16} color={colors.subtle} />
          </PressableScale>
        ))}
      </View>
      {!consented ? (
        <Text variant="caption" align="center">
          I won’t look at your health records, because you haven’t allowed it. Answers will be general.
        </Text>
      ) : null}
    </View>
  );
}

function Composer({
  value,
  onChange,
  onSend,
  disabled,
  bottom,
}: {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  disabled: boolean;
  bottom: number;
}) {
  const ready = value.trim().length > 0 && !disabled;
  return (
    <View style={{ paddingHorizontal: 12, paddingBottom: bottom, paddingTop: 6 }}>
      <View
        style={[
          {
            flexDirection: 'row',
            alignItems: 'flex-end',
            gap: 8,
            padding: 6,
            paddingLeft: 18,
            borderRadius: 30,
            backgroundColor: 'rgba(255,255,255,0.96)',
            borderWidth: 1,
            borderColor: 'rgba(124,108,242,0.25)',
          },
          shadows.card,
        ]}
      >
        <TextInput
          value={value}
          onChangeText={onChange}
          placeholder="Ask about your health…"
          placeholderTextColor={colors.subtle}
          multiline
          maxLength={2000}
          accessibilityLabel="Message"
          onSubmitEditing={onSend}
          blurOnSubmit={Platform.OS === 'web'}
          style={
            {
              flex: 1,
              minHeight: 44,
              maxHeight: 120,
              paddingTop: 12,
              paddingBottom: 12,
              fontFamily: fonts.regular,
              fontSize: 16,
              color: colors.ink,
              outlineStyle: 'none',
            } as object
          }
        />
        <PressableScale
          onPress={onSend}
          disabled={!ready}
          accessibilityRole="button"
          accessibilityLabel="Send"
          accessibilityState={{ disabled: !ready }}
          style={[{ width: 44, height: 44, borderRadius: 22, overflow: 'hidden', opacity: ready ? 1 : 0.45 }, ready ? shadows.violet : null]}
        >
          <LinearGradient colors={[...gradients.assistant]} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
            {disabled && value.trim() ? <ActivityIndicator color="#FFFFFF" /> : <Icon name="send" size={19} color="#FFFFFF" strokeWidth={2} />}
          </LinearGradient>
        </PressableScale>
      </View>
      <Text variant="caption" align="center" style={{ marginTop: 6, fontSize: 11 }}>
        Not a substitute for a doctor. In an emergency call 108 or 112.
      </Text>
    </View>
  );
}

function HistorySheet({ visible, onClose, onOpen }: { visible: boolean; onClose: () => void; onOpen: (id: string) => void }) {
  const sessions = useChatSessions();
  return (
    <Sheet visible={visible} onClose={onClose} title="Past conversations">
      {sessions.isPending ? (
        <ActivityIndicator color={colors.violet} />
      ) : !sessions.data?.length ? (
        <Text variant="body" color={colors.muted}>
          Nothing yet. Your conversations will be kept here.
        </Text>
      ) : (
        <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: 8 }}>
          {sessions.data.map((s) => (
            <PressableScale
              key={s.id}
              onPress={() => onOpen(s.id)}
              accessibilityRole="button"
              style={{ padding: 12, borderRadius: 16, backgroundColor: '#F5F4FC', gap: 2 }}
            >
              <Text variant="bodyMedium" numberOfLines={1}>
                {s.title ?? 'Conversation'}
              </Text>
              <Text variant="caption">
                {s.last_message_at
                  ? new Date(s.last_message_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })
                  : ''}
              </Text>
            </PressableScale>
          ))}
        </ScrollView>
      )}
    </Sheet>
  );
}
