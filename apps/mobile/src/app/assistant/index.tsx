import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, TextInput, View, type ScrollViewInstance } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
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
import { MAX_SECONDS, useReadAloud, useVoiceQuestion, type VoiceState } from '@/features/assistant/voice';
import { usePatientHome } from '@/features/visits/api';
import { ErrorNote } from '@/features/visits/components';
import { dateLocale } from '@/lib/i18n';
import { useDevicePreference } from '@/lib/preferences';
import { colors, fonts, gradients, shadows } from '@/theme/tokens';

const SUGGESTIONS: { icon: IconName; key: 'cholesterol' | 'sideEffects' | 'book' | 'visiting'; tint: string; ink: string }[] = [
  { icon: 'flask', key: 'cholesterol', tint: '#E3F0FF', ink: colors['blue-deep'] },
  { icon: 'pill', key: 'sideEffects', tint: '#FFEDE3', ink: '#A6461A' },
  { icon: 'calendar', key: 'book', tint: colors['mint-soft'], ink: colors['mint-deep'] },
  { icon: 'location', key: 'visiting', tint: '#FFF3D6', ink: colors.today },
];

type Emergency = { kind: string; title: string; steps: string[]; numbers: { label: string; number: string }[] };

export default function AssistantScreen() {
  const { t } = useTranslation(['assistant', 'common']);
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
  const voiceOn = status.data?.voice === true && !unavailable;
  const empty = chat.messages.length === 0 && !chat.pending && !chat.loading;
  const busy = chat.pending != null;
  const speech = useReadAloud();
  // A spoken question is sent straight away, and its answer is read out.
  const voice = useVoiceQuestion((text, language) => {
    void chat.send(text, { language }).then((reply) => {
      if (reply) void speech.play(reply);
    });
  });

  // Settings can ask for every answer to be read out, typed questions included.
  const readAloudAll = useDevicePreference('readAloud');

  const submit = (text = draft) => {
    if (!text.trim() || busy || unavailable) return;
    setDraft('');
    speech.stop();
    void chat.send(text).then((reply) => {
      if (reply && readAloudAll && voiceOn) void speech.play(reply);
    });
  };

  return (
    <View style={{ flex: 1 }}>
      <MeshBackground />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <IconButton icon="back" label={t('common:back')} size={44} onPress={() => (router.canGoBack() ? router.back() : router.replace('/patient/home'))} />
          <View style={{ flex: 1 }}>
            <Text variant="subheading" accessibilityRole="header">
              {t('title')}
            </Text>
            <Text variant="caption" color={colors['violet-deep']} numberOfLines={1}>
              {t('subtitle')}
            </Text>
          </View>
          <IconButton icon="clock" label={t('pastConversations')} size={44} onPress={() => setHistoryOpen(true)} />
          <IconButton icon="plus" label={t('newConversation')} size={44} onPress={chat.reset} />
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
                speech={speech.current}
                onSpeak={voiceOn ? speech.toggle : undefined}
              />
            ),
          )}
          {chat.pending ? <PendingMessage pending={chat.pending} /> : null}
          <ErrorNote message={chat.error ?? confirm.error?.message ?? voice.error ?? speech.error ?? undefined} />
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
          voice={
            voiceOn
              ? {
                  state: voice.state,
                  seconds: voice.seconds,
                  onStart: () => {
                    speech.stop();
                    voice.clearError();
                    void voice.start();
                  },
                  onStop: voice.stop,
                  onCancel: voice.cancel,
                }
              : null
          }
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

function Welcome({ name, onPick, consented }: { name: string | null; onPick: (text: string) => void; consented: boolean }) {
  const { t } = useTranslation('assistant');
  return (
    <View style={{ flex: 1, justifyContent: 'center', gap: 18 }}>
      <View style={{ alignItems: 'center', gap: 6 }}>
        <CareMascot size={128} />
        <Text variant="title" align="center">
          {name ? t('greetingNamed', { name }) : t('greeting')}
        </Text>
        <Text variant="body" color={colors.muted} align="center">
          {t('intro')}
        </Text>
      </View>
      <View style={{ gap: 10 }}>
        {SUGGESTIONS.map((s) => (
          <PressableScale
            key={s.key}
            onPress={() => onPick(t(`suggestions.${s.key}`))}
            accessibilityRole="button"
            accessibilityLabel={t('ask', { text: t(`suggestions.${s.key}`) })}
            style={[
              { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.82)' },
              shadows.soft,
            ]}
          >
            <View style={{ width: 38, height: 38, borderRadius: 13, backgroundColor: s.tint, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={s.icon} size={18} color={s.ink} />
            </View>
            <Text variant="label" color={colors.ink} style={{ flex: 1 }}>
              {t(`suggestions.${s.key}`)}
            </Text>
            <Icon name="arrowUpRight" size={16} color={colors.subtle} />
          </PressableScale>
        ))}
      </View>
      {!consented ? (
        <Text variant="caption" align="center">
          {t('noConsent')}
        </Text>
      ) : null}
    </View>
  );
}

type VoiceControls = {
  state: VoiceState;
  seconds: number;
  onStart: () => void;
  onStop: () => void;
  onCancel: () => void;
};

function Composer({
  value,
  onChange,
  onSend,
  disabled,
  bottom,
  voice,
}: {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  disabled: boolean;
  bottom: number;
  voice: VoiceControls | null;
}) {
  const { t } = useTranslation(['assistant', 'common']);
  const ready = value.trim().length > 0 && !disabled;
  const listening = voice?.state === 'recording';
  const hearing = voice?.state === 'transcribing';
  // With nothing typed, the round button asks out loud instead of sending.
  const mic = voice != null && !value.trim() && !listening && !hearing;
  const action = listening ? voice.onStop : mic ? voice.onStart : onSend;
  const actionOn = listening || (mic ? !disabled : ready);

  return (
    <View style={{ paddingHorizontal: 12, paddingBottom: bottom, paddingTop: 6 }}>
      <View
        style={[
          {
            flexDirection: 'row',
            alignItems: 'flex-end',
            gap: 8,
            padding: 6,
            paddingLeft: listening || hearing ? 6 : 18,
            borderRadius: 30,
            backgroundColor: 'rgba(255,255,255,0.96)',
            borderWidth: 1,
            borderColor: listening ? 'rgba(240,80,122,0.4)' : 'rgba(124,108,242,0.25)',
          },
          shadows.card,
        ]}
      >
        {listening ? (
          <Listening seconds={voice.seconds} onCancel={voice.onCancel} />
        ) : hearing ? (
          <View style={{ flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 12 }} accessibilityLiveRegion="polite">
            <ActivityIndicator color={colors.violet} />
            <Text variant="label" color={colors['violet-deep']}>
              {t('transcribing')}
            </Text>
          </View>
        ) : (
          <TextInput
            value={value}
            onChangeText={onChange}
            placeholder={voice ? t('placeholderVoice') : t('placeholder')}
            placeholderTextColor={colors.subtle}
            multiline
            maxLength={2000}
            accessibilityLabel={t('message')}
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
        )}
        <PressableScale
          onPress={action}
          disabled={!actionOn || hearing}
          accessibilityRole="button"
          accessibilityLabel={listening ? t('finishAndSend') : mic ? t('askOutLoud') : t('send')}
          accessibilityState={{ disabled: !actionOn || hearing }}
          style={[
            { width: 44, height: 44, borderRadius: 22, overflow: 'hidden', opacity: actionOn && !hearing ? 1 : 0.45 },
            actionOn ? shadows.violet : null,
          ]}
        >
          <LinearGradient
            colors={listening ? ['#FF8AA4', '#F0507A'] : [...gradients.assistant]}
            style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}
          >
            {listening ? (
              <Icon name="send" size={19} color="#FFFFFF" strokeWidth={2} />
            ) : mic ? (
              <Icon name="mic" size={20} color="#FFFFFF" strokeWidth={2} />
            ) : disabled && value.trim() ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Icon name="send" size={19} color="#FFFFFF" strokeWidth={2} />
            )}
          </LinearGradient>
        </PressableScale>
      </View>
      <Text variant="caption" align="center" style={{ marginTop: 6, fontSize: 11 }}>
        {t('common:emergencyFooter')}
      </Text>
    </View>
  );
}

/** The recording strip: cancel, a live dot, the time, and how much of the 30 seconds is left. */
function Listening({ seconds, onCancel }: { seconds: number; onCancel: () => void }) {
  const { t } = useTranslation('assistant');
  const pulse = useSharedValue(1);
  useEffect(() => {
    pulse.value = withRepeat(withTiming(0.35, { duration: 650 }), -1, true);
  }, [pulse]);
  const dot = useAnimatedStyle(() => ({ opacity: pulse.value, transform: [{ scale: 0.8 + pulse.value * 0.4 }] }));
  const left = Math.max(0, MAX_SECONDS - seconds);
  return (
    <View style={{ flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10 }} accessibilityLiveRegion="polite">
      <PressableScale
        onPress={onCancel}
        accessibilityRole="button"
        accessibilityLabel={t('cancelRecording')}
        style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F2F4F7' }}
      >
        <Icon name="close" size={18} color={colors.muted} />
      </PressableScale>
      <Animated.View style={[{ width: 10, height: 10, borderRadius: 5, backgroundColor: '#F0507A' }, dot]} />
      <View style={{ flex: 1, gap: 5 }}>
        <Text variant="label" color={colors.ink}>
          {t('listening', { time: `0:${String(seconds).padStart(2, '0')}` })}
        </Text>
        <View style={{ height: 4, borderRadius: 2, backgroundColor: '#FBE3EA', overflow: 'hidden' }}>
          <View style={{ width: `${(seconds / MAX_SECONDS) * 100}%`, height: 4, borderRadius: 2, backgroundColor: '#F0507A' }} />
        </View>
      </View>
      <Text variant="caption" style={{ fontSize: 11, marginRight: 2 }}>
        {t('secondsLeft', { count: left })}
      </Text>
    </View>
  );
}

function HistorySheet({ visible, onClose, onOpen }: { visible: boolean; onClose: () => void; onOpen: (id: string) => void }) {
  const { t } = useTranslation('assistant');
  const sessions = useChatSessions();
  return (
    <Sheet visible={visible} onClose={onClose} title={t('pastConversations')}>
      {sessions.isPending ? (
        <ActivityIndicator color={colors.violet} />
      ) : !sessions.data?.length ? (
        <Text variant="body" color={colors.muted}>
          {t('historyEmpty')}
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
                {s.title ?? t('conversation')}
              </Text>
              <Text variant="caption">
                {s.last_message_at
                  ? new Date(s.last_message_at).toLocaleString(dateLocale(), { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true })
                  : ''}
              </Text>
            </PressableScale>
          ))}
        </ScrollView>
      )}
    </Sheet>
  );
}
