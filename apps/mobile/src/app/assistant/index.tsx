import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Linking,
  Platform,
  ScrollView,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
// Edge-to-edge Android doesn't resize for the keyboard; this lifts the composer itself.
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/icons/icon';
import { CareMascot } from '@/components/mascot/care-mascot';
import { IconButton } from '@/components/ui/icon-button';
import { MeshBackground } from '@/components/ui/mesh-background';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { useAssistantStatus, useChat, useChatSessions, useConfirmBooking, useFeedback } from '@/features/assistant/api';
import { announceReply } from '@/features/assistant/announce';
import {
  AssistantMessage,
  EmergencyTakeover,
  PendingMessage,
  SourceSheet,
  UserBubble,
} from '@/features/assistant/components';
import type { ChatMessage } from '@/features/assistant/stream';
import { MAX_PHOTOS, useAttachedPhotos, type AttachedPhoto } from '@/features/assistant/photos';
import { MAX_SECONDS, useReadAloud, useVoiceQuestion, type VoiceState } from '@/features/assistant/voice';
import { ErrorNote } from '@/features/visits/components';
import { dateLocale } from '@/lib/i18n';
import { useDevicePreference } from '@/lib/preferences';
import { colors, fonts, shadows } from '@/theme/tokens';

const SUGGESTIONS = ['cholesterol', 'sideEffects', 'book'] as const;

type Emergency = { kind: string; title: string; steps: string[]; numbers: { label: string; number: string }[] };

export default function AssistantScreen() {
  const { t } = useTranslation(['assistant', 'common']);
  const insets = useSafeAreaInsets();
  const { session } = useLocalSearchParams<{ session?: string }>();
  const [emergency, setEmergency] = useState<Emergency | null>(null);
  // An emergency takes over the screen the moment it arrives.
  const chat = useChat(session ?? null, setEmergency);
  const status = useAssistantStatus();
  const confirm = useConfirmBooking(chat.sessionId);
  const feedback = useFeedback(chat.sessionId);
  const [draft, setDraft] = useState('');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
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

  const photos = useAttachedPhotos();

  const submit = (text = draft) => {
    if ((!text.trim() && !photos.ready.length) || busy || unavailable || photos.uploading) return;
    const ids = photos.ready;
    setDraft('');
    photos.clear();
    speech.stop();
    void chat.send(text, undefined, ids).then((reply) => {
      if (!reply) return;
      // Either it's read aloud, or a screen reader (if one is on) reads it out politely.
      if (readAloudAll && voiceOn) void speech.play(reply);
      else announceReply(reply, (body) => t('replyAnnouncement', { text: body }));
    });
  };

  return (
    <View style={{ flex: 1 }} testID="screen-assistant">
      <MeshBackground />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center' }}>
          <IconButton
            icon="back"
            label={t('common:back')}
            size={44}
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/patient/home'))}
            testID="assistant-back"
          />
          <Text variant="subheading" align="center" accessibilityRole="header" numberOfLines={1} style={{ flex: 1 }}>
            {t('title')}
          </Text>
          <IconButton icon="more" label={t('menu')} size={44} onPress={() => setMenuOpen(true)} testID="assistant-menu" />
        </View>

        <ScrollView
          ref={scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
          contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 18, gap: 14 }}
        >
          {chat.loading ? (
            <ActivityIndicator color={colors.violet} style={{ marginTop: 40 }} accessibilityLabel={t('stage.safety')} />
          ) : null}
          {empty ? (
            <Welcome consented={status.data?.consented ?? true} />
          ) : null}
          {chat.messages.map((m) =>
            m.role === 'user' ? (
              <UserBubble key={m.id} text={m.content} photos={m.attachments} />
            ) : (
              <AssistantMessage
                key={m.id}
                message={m}
                onCite={(message, label) => setCite({ message, label })}
                onConfirm={(message, option) => confirm.mutate({ messageId: message.id, option })}
                confirming={confirm.isPending && confirm.variables?.messageId === m.id}
                confirmingOption={
                  confirm.isPending && confirm.variables?.messageId === m.id ? (confirm.variables.option ?? null) : null
                }
                onFeedback={(message, helpful) => feedback.mutate({ messageId: message.id, helpful })}
                onEmergency={setEmergency}
                speech={speech.current}
                onSpeak={voiceOn ? speech.toggle : undefined}
              />
            ),
          )}
          {chat.pending ? <PendingMessage pending={chat.pending} /> : null}
          <ErrorNote message={chat.error ?? confirm.error?.message ?? voice.error ?? speech.error ?? photos.error ?? undefined} />
        </ScrollView>

        {unavailable ? (
          <View style={{ marginHorizontal: 16, marginBottom: 8, padding: 12, borderRadius: 16, backgroundColor: colors['today-soft'] }}>
            <Text variant="label" color={colors.today}>
              {unavailable}
            </Text>
          </View>
        ) : null}
        {empty && !unavailable ? <SuggestionChips onPick={submit} /> : null}
        <Composer
          value={draft}
          onChange={setDraft}
          onSend={() => submit()}
          disabled={busy || unavailable != null}
          bottom={Math.max(insets.bottom, 12)}
          photos={photos.photos}
          canSendPhotos={photos.ready.length > 0 && !photos.uploading}
          onPickPhoto={(source) => {
            photos.clearError();
            void photos.add(source);
          }}
          onRemovePhoto={photos.remove}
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
      <ChatMenu
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        onNew={() => {
          setMenuOpen(false);
          chat.reset();
        }}
        onHistory={() => {
          setMenuOpen(false);
          setHistoryOpen(true);
        }}
      />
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

function Welcome({ consented }: { consented: boolean }) {
  const { t } = useTranslation('assistant');
  return (
    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: 28, paddingBottom: 12 }}>
      <CareMascot size={176} />
      <Text
        align="center"
        accessibilityRole="header"
        style={{ fontFamily: fonts.bold, fontSize: 34, lineHeight: 41, letterSpacing: -1.1, color: colors.ink }}
      >
        {t('headline.start')}
        {'\n'}
        {/* Was #8A7BF4: deepened so the large accent words reach 3:1 on the background washes. */}
        <Text style={{ fontFamily: fonts.bold, fontSize: 34, lineHeight: 41, letterSpacing: -1.1, color: '#7766F0' }}>
          {t('headline.accent')}
        </Text>{' '}
        {t('headline.end')}
      </Text>
      {!consented ? (
        <Text variant="caption" align="center" style={{ maxWidth: 300 }}>
          {t('noConsent')}
        </Text>
      ) : null}
    </View>
  );
}

/** Suggested questions as small pills in a row above the chat box. */
function SuggestionChips({ onPick }: { onPick: (text: string) => void }) {
  const { t } = useTranslation('assistant');
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      style={{ flexGrow: 0, flexShrink: 0 }}
      contentContainerStyle={{ gap: 8, paddingHorizontal: 12, paddingTop: 4, paddingBottom: 6, alignItems: 'center' }}
    >
      {SUGGESTIONS.map((key) => (
        <PressableScale
          key={key}
          onPress={() => onPick(t(`suggestions.${key}`))}
          accessibilityRole="button"
          accessibilityLabel={t('ask', { text: t(`suggestions.${key}`) })}
          hitSlop={{ top: 2, bottom: 2 }}
          testID={`chat-suggestion-${key}`}
          style={{
            minHeight: 40,
            paddingHorizontal: 16,
            borderRadius: 20,
            justifyContent: 'center',
            backgroundColor: 'rgba(255,255,255,0.72)',
            borderWidth: 1,
            borderColor: 'rgba(255,255,255,0.95)',
          }}
        >
          <Text variant="label" color={colors['ink-soft']} maxFontSizeMultiplier={1.4}>
            {t(`chips.${key}`)}
          </Text>
        </PressableScale>
      ))}
    </ScrollView>
  );
}

/** The header's ⋮ menu. */
function ChatMenu({
  visible,
  onClose,
  onNew,
  onHistory,
}: {
  visible: boolean;
  onClose: () => void;
  onNew: () => void;
  onHistory: () => void;
}) {
  const { t } = useTranslation('assistant');
  const rows: { icon: IconName; label: string; onPress: () => void }[] = [
    { icon: 'plus', label: t('newConversation'), onPress: onNew },
    { icon: 'clock', label: t('pastConversations'), onPress: onHistory },
  ];
  return (
    <Sheet visible={visible} onClose={onClose} title={t('title')}>
      <View style={{ gap: 8 }}>
        {rows.map((r) => (
          <PressableScale
            key={r.label}
            onPress={r.onPress}
            accessibilityRole="button"
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 18, backgroundColor: '#F5F4FC' }}
          >
            <View style={{ width: 40, height: 40, borderRadius: 14, backgroundColor: colors['violet-soft'], alignItems: 'center', justifyContent: 'center' }}>
              <Icon name={r.icon} size={19} color={colors['violet-deep']} />
            </View>
            <Text variant="bodyMedium" style={{ flex: 1, fontFamily: fonts.semibold }}>
              {r.label}
            </Text>
            <Icon name="chevronRight" size={18} color={colors.subtle} />
          </PressableScale>
        ))}
      </View>
    </Sheet>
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
  photos,
  canSendPhotos,
  onPickPhoto,
  onRemovePhoto,
}: {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  disabled: boolean;
  bottom: number;
  voice: VoiceControls | null;
  photos: AttachedPhoto[];
  canSendPhotos: boolean;
  onPickPhoto: (source: 'camera' | 'library') => void;
  onRemovePhoto: (key: string) => void;
}) {
  const { t } = useTranslation(['assistant', 'common']);
  const uploading = photos.some((p) => p.status === 'uploading');
  const ready = (value.trim().length > 0 || canSendPhotos) && !uploading && !disabled;
  const listening = voice?.state === 'recording';
  const hearing = voice?.state === 'transcribing';
  const full = photos.length >= MAX_PHOTOS;
  const sending = disabled && (value.trim().length > 0 || photos.length > 0);

  return (
    <View style={{ paddingHorizontal: 12, paddingBottom: bottom, paddingTop: 6 }}>
      {/* A soft iridescent frame (red while recording); the strip and the white input
          card sit inside it. */}
      <LinearGradient
        colors={listening ? ['#FFC2CF', '#FFD9E1', '#FFC2CF'] : ['#BFD8FF', '#DCCFFF', '#FFD8C7', '#C9F1DE']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[{ borderRadius: 30, padding: 4 }, shadows.card]}
      >
        {/* A quiet strip: what this is, and where to go in an emergency. */}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
            paddingHorizontal: 14,
            paddingTop: 6,
            paddingBottom: 8,
          }}
        >
          {/* Two lines allowed so the disclaimer isn't cut off with large text. */}
          <Text variant="caption" color={colors['ink-soft']} numberOfLines={2} style={{ flexShrink: 1, fontSize: 12 }}>
            {t('notADoctor')}
          </Text>
          <PressableScale
            onPress={() => Linking.openURL('tel:108')}
            accessibilityRole="button"
            accessibilityLabel={t('emergencyCall')}
            hitSlop={8}
          >
            <Text variant="caption" color={colors.urgent} style={{ fontFamily: fonts.semibold, fontSize: 12 }}>
              {t('emergencyCall')}
            </Text>
          </PressableScale>
        </View>

        <View
          style={{
            backgroundColor: '#FFFFFF',
            borderRadius: 26,
            paddingHorizontal: 12,
            paddingTop: 10,
            paddingBottom: 10,
            gap: 10,
          }}
        >
          {photos.length ? <PhotoTray photos={photos} onRemove={onRemovePhoto} /> : null}

          {listening ? (
            <Listening seconds={voice.seconds} />
          ) : hearing ? (
            <View style={{ minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 10 }} accessibilityLiveRegion="polite">
              <ActivityIndicator color={colors.violet} />
              <Text variant="label" color={colors['violet-deep']}>
                {t('transcribing')}
              </Text>
            </View>
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
              <View style={{ paddingTop: 11 }}>
                <Icon name="sparkle" size={18} color={colors.violet} />
              </View>
              <TextInput
                value={value}
                onChangeText={onChange}
                placeholder={photos.length ? t('photos.placeholder') : t('placeholderShort')}
                placeholderTextColor={colors.subtle}
                multiline
                maxLength={2000}
                accessibilityLabel={t('message')}
                testID="chat-input"
                onSubmitEditing={onSend}
                blurOnSubmit={Platform.OS === 'web'}
                style={
                  {
                    flex: 1,
                    minHeight: 40,
                    maxHeight: 120,
                    paddingTop: 9,
                    paddingBottom: 9,
                    fontFamily: fonts.regular,
                    fontSize: 16,
                    color: colors.ink,
                    outlineStyle: 'none',
                  } as object
                }
              />
            </View>
          )}

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {listening ? (
              <RoundButton icon="close" label={t('cancelRecording')} onPress={voice.onCancel} />
            ) : (
              <>
                <RoundButton
                  icon="image"
                  label={t('photos.chooseLibrary')}
                  onPress={() => onPickPhoto('library')}
                  disabled={disabled || hearing || full}
                />
                {Platform.OS !== 'web' ? (
                  <RoundButton
                    icon="camera"
                    label={t('photos.takePhoto')}
                    onPress={() => onPickPhoto('camera')}
                    disabled={disabled || hearing || full}
                  />
                ) : null}
                {voice ? (
                  <RoundButton
                    icon="mic"
                    label={t('askOutLoud')}
                    onPress={voice.onStart}
                    disabled={disabled || hearing || value.trim().length > 0 || photos.length > 0}
                  />
                ) : null}
              </>
            )}
            <View style={{ flex: 1 }} />
            <PressableScale
              onPress={listening ? voice.onStop : onSend}
              disabled={listening ? false : !ready}
              accessibilityRole="button"
              accessibilityLabel={listening ? t('finishAndSend') : t('send')}
              accessibilityState={{ disabled: listening ? false : !ready, busy: sending }}
              testID="chat-send"
              style={{
                width: 44,
                height: 44,
                borderRadius: 22,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: listening ? '#F0507A' : ready ? colors.ink : '#E9ECF1',
              }}
            >
              {sending ? (
                <ActivityIndicator color={colors.muted} />
              ) : (
                <Icon name="send" size={18} color={listening || ready ? '#FFFFFF' : colors.subtle} strokeWidth={2} />
              )}
            </PressableScale>
          </View>
        </View>
      </LinearGradient>
    </View>
  );
}

/** A small round grey button for the chat box's tools. */
function RoundButton({
  icon,
  label,
  onPress,
  disabled,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled }}
      hitSlop={2}
      style={{
        width: 40,
        height: 40,
        borderRadius: 20,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: '#F2F4F7',
        opacity: disabled ? 0.45 : 1,
      }}
    >
      <Icon name={icon} size={19} color={colors.ink} />
    </PressableScale>
  );
}

function Listening({ seconds }: { seconds: number }) {
  const { t } = useTranslation('assistant');
  const pulse = useSharedValue(1);
  const reduceMotion = useReducedMotion();
  useEffect(() => {
    // With reduced motion the dot stays still; the timer and bar still show it's recording.
    pulse.value = reduceMotion ? 1 : withRepeat(withTiming(0.35, { duration: 650 }), -1, true);
  }, [pulse, reduceMotion]);
  const dot = useAnimatedStyle(() => ({ opacity: pulse.value, transform: [{ scale: 0.8 + pulse.value * 0.4 }] }));
  const left = Math.max(0, MAX_SECONDS - seconds);
  return (
    <View style={{ minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 10 }} accessibilityLiveRegion="polite">
      <Animated.View
        importantForAccessibility="no"
        accessibilityElementsHidden
        style={[{ width: 10, height: 10, borderRadius: 5, backgroundColor: '#F0507A' }, dot]}
      />
      <View style={{ flex: 1, gap: 5 }}>
        <Text variant="label" color={colors.ink}>
          {t('listening', { time: `0:${String(seconds).padStart(2, '0')}` })}
        </Text>
        <View style={{ height: 4, borderRadius: 2, backgroundColor: '#FBE3EA', overflow: 'hidden' }}>
          <View style={{ width: `${(seconds / MAX_SECONDS) * 100}%`, height: 4, borderRadius: 2, backgroundColor: '#F0507A' }} />
        </View>
      </View>
      <Text variant="caption" style={{ fontSize: 11 }}>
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


/** Photos waiting to be sent: thumbnails with a remove button, dimmed while uploading. */
function PhotoTray({ photos, onRemove }: { photos: AttachedPhoto[]; onRemove: (key: string) => void }) {
  const { t } = useTranslation('assistant');
  return (
    <View style={{ flexDirection: 'row', gap: 10, paddingHorizontal: 6, paddingBottom: 10 }}>
      {photos.map((p) => (
        <View key={p.key} style={[{ width: 68, height: 68, borderRadius: 18 }, shadows.soft]}>
          <Image
            source={{ uri: p.uri }}
            accessibilityLabel={t('photos.yourPhoto')}
            contentFit="cover"
            transition={150}
            style={{
              width: 68,
              height: 68,
              borderRadius: 18,
              borderWidth: 2,
              borderColor: p.status === 'failed' ? colors.emergency : '#FFFFFF',
              opacity: p.status === 'uploading' ? 0.55 : 1,
            }}
          />
          {p.status === 'uploading' ? (
            <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }}>
              <ActivityIndicator color={colors['violet-deep']} />
            </View>
          ) : null}
          <PressableScale
            onPress={() => onRemove(p.key)}
            accessibilityRole="button"
            accessibilityLabel={t('photos.remove')}
            hitSlop={10}
            style={{
              position: 'absolute',
              top: -6,
              right: -6,
              width: 24,
              height: 24,
              borderRadius: 12,
              backgroundColor: colors.ink,
              borderWidth: 2,
              borderColor: '#FFFFFF',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="close" size={12} color="#FFFFFF" strokeWidth={2.4} />
          </PressableScale>
        </View>
      ))}
    </View>
  );
}

