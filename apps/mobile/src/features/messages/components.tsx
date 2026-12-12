import { LinearGradient } from 'expo-linear-gradient';
import { memo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Platform, ScrollView, TextInput, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';

import { Icon, type IconName } from '@/components/icons/icon';
import { Avatar } from '@/components/ui/avatar';
import { Chip } from '@/components/ui/chip';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Text } from '@/components/ui/text';
import { colors, fonts, gradients, shadows } from '@/theme/tokens';

import { isSending, type Contact, type Message, type ReplyDraft, type Thread } from './api';
import { clock12h } from '@/features/visits/format';

/* --- Conversation list --------------------------------------------------------------------- */

/** One conversation: who it's with, the last message, when, and a dot if something's unread. */
export const ThreadRow = memo(function ThreadRow({
  thread: th,
  side,
  onPress,
}: {
  thread: Thread;
  side: 'patient' | 'doctor';
  /** Gets the thread back, so a list can pass one stable handler and rows stay memoised. */
  onPress: (thread: Thread) => void;
}) {
  const { t } = useTranslation('messages');
  const preview = th.last_preview
    ? th.last_sender === side
      ? t('you', { text: th.last_preview })
      : th.last_preview
    : t('noMessagesYet');
  const time = clock12h(th.last_label ?? '');
  return (
    <PressableScale
      onPress={() => onPress(th)}
      accessibilityRole="button"
      accessibilityLabel={t(th.unread ? 'threadA11yUnread' : 'threadA11y', { name: th.other_name, preview, time })}
      testID="thread-row"
      pressedScale={0.98}
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 12,
          padding: 12,
          paddingRight: 14,
          borderRadius: 24,
          backgroundColor: th.unread ? '#FFFFFF' : 'rgba(255,255,255,0.74)',
          borderWidth: 1,
          borderColor: th.unread ? 'rgba(61,126,240,0.22)' : 'rgba(255,255,255,0.9)',
        },
        th.unread ? shadows.card : shadows.soft,
      ]}
    >
      <View>
        <Avatar name={th.other_name} size={52} />
        {th.unread ? (
          <View
            style={{
              position: 'absolute',
              top: -1,
              right: -1,
              width: 14,
              height: 14,
              borderRadius: 7,
              backgroundColor: colors.pink,
              borderWidth: 2,
              borderColor: '#FFFFFF',
            }}
          />
        ) : null}
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text variant="subheading" numberOfLines={1} style={{ flex: 1 }}>
            {th.other_name}
          </Text>
          <Text
            variant="caption"
            color={th.unread ? colors['blue-deep'] : colors.subtle}
            style={th.unread ? { fontFamily: fonts.semibold } : undefined}
          >
            {time}
          </Text>
        </View>
        {th.other_detail ? (
          <Text variant="caption" numberOfLines={1} color={colors.subtle}>
            {th.other_detail}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2 }}>
          <Text
            variant="label"
            numberOfLines={1}
            color={th.unread ? colors.ink : colors.muted}
            style={[{ flex: 1 }, th.unread ? { fontFamily: fonts.semibold } : null]}
          >
            {preview}
          </Text>
          {th.unread ? (
            <LinearGradient colors={[...gradients.blue]} style={{ width: 10, height: 10, borderRadius: 5 }} />
          ) : null}
        </View>
      </View>
    </PressableScale>
  );
});

/** Someone you can start a conversation with, in the "New message" sheet. */
export function ContactRow({ contact: c, onPress, busy }: { contact: Contact; onPress: () => void; busy: boolean }) {
  const { t } = useTranslation('messages');
  return (
    <PressableScale
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={t('contactA11y', { name: c.name })}
      accessibilityState={{ busy }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, minHeight: 60, borderRadius: 20, backgroundColor: '#F6F7FB' }}
    >
      <Avatar name={c.name} size={44} />
      <View style={{ flex: 1, gap: 1 }}>
        <Text variant="bodyMedium" numberOfLines={1}>
          {c.name}
        </Text>
        {c.detail ? (
          <Text variant="caption" numberOfLines={1}>
            {c.detail}
          </Text>
        ) : null}
      </View>
      <View
        style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors['blue-soft'], alignItems: 'center', justifyContent: 'center' }}
      >
        {busy ? <ActivityIndicator size="small" color={colors['blue-deep']} /> : <Icon name="chat" size={17} color={colors['blue-deep']} />}
      </View>
    </PressableScale>
  );
}

/** A friendly empty state: a bright round badge, a line of text and an optional action. */
export function EmptyState({ icon = 'chat', title, body, action }: { icon?: IconName; title: string; body: string; action?: ReactNode }) {
  return (
    <Animated.View entering={FadeIn.duration(260)} style={{ alignItems: 'center', gap: 10, paddingVertical: 26, paddingHorizontal: 16 }}>
      <View style={[{ width: 84, height: 84, borderRadius: 42, overflow: 'hidden' }, shadows.soft]}>
        <LinearGradient
          colors={['#DCEBFF', '#BCD5FF', '#E3DEFB']}
          start={{ x: 0.1, y: 0 }}
          end={{ x: 0.9, y: 1 }}
          style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}
        >
          <Icon name={icon} size={36} color={colors['blue-deep']} strokeWidth={1.9} />
        </LinearGradient>
      </View>
      <Text variant="heading" align="center">
        {title}
      </Text>
      <Text variant="body" color={colors.muted} align="center" style={{ maxWidth: 300 }}>
        {body}
      </Text>
      {action ? <View style={{ marginTop: 6 }}>{action}</View> : null}
    </Animated.View>
  );
}

/* --- Conversation ------------------------------------------------------------------------- */

/**
 * One message. Mine sit on the right in lavender (like questions to the care assistant);
 * theirs on the left on frosted white, with their avatar on the last of a run.
 */
export const MessageBubble = memo(function MessageBubble({
  message: m,
  name,
  showAvatar,
  showTime,
}: {
  message: Message;
  /** The other person's name, for their avatar. */
  name: string;
  showAvatar: boolean;
  showTime: boolean;
}) {
  const { t } = useTranslation('messages');
  const sending = isSending(m);
  const time = sending ? t('sending') : clock12h(m.time_label);
  if (m.mine) {
    return (
      <Animated.View entering={FadeInDown.duration(220)} style={{ alignSelf: 'flex-end', maxWidth: '84%', gap: 4 }}>
        <View
          style={{
            backgroundColor: colors.lavender,
            borderRadius: 22,
            borderBottomRightRadius: showTime ? 6 : 22,
            paddingHorizontal: 16,
            paddingVertical: 11,
            opacity: sending ? 0.7 : 1,
          }}
        >
          <Text variant="body">{m.body}</Text>
        </View>
        {showTime ? (
          <Text variant="caption" align="right" style={{ fontSize: 11, marginRight: 6 }}>
            {time}
          </Text>
        ) : null}
      </Animated.View>
    );
  }
  return (
    <Animated.View entering={FadeIn.duration(240)} style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, maxWidth: '88%' }}>
      <View style={{ width: 30, marginBottom: showTime ? 20 : 0 }}>{showAvatar ? <Avatar name={name} size={30} ring={false} /> : null}</View>
      <View style={{ flexShrink: 1, gap: 4 }}>
        <View
          style={[
            {
              backgroundColor: 'rgba(255,255,255,0.92)',
              borderRadius: 22,
              borderBottomLeftRadius: showAvatar ? 6 : 22,
              borderWidth: 1,
              borderColor: 'rgba(255,255,255,0.95)',
              paddingHorizontal: 16,
              paddingVertical: 11,
            },
            shadows.soft,
          ]}
        >
          <Text variant="body">{m.body}</Text>
        </View>
        {showTime ? (
          <Text variant="caption" style={{ fontSize: 11, marginLeft: 6 }}>
            {time}
          </Text>
        ) : null}
      </View>
    </Animated.View>
  );
});

/** The writing box: a white pill with a round send button, the same as the care assistant's. */
export function Composer({
  value,
  onChange,
  onSend,
  disabled,
  bottom,
  ai,
}: {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  disabled: boolean;
  bottom: number;
  /** The text came from an AI draft: a violet edge until it's sent. */
  ai?: boolean;
}) {
  const { t } = useTranslation('messages');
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
            borderWidth: ai ? 1.5 : 1,
            borderColor: ai ? colors.violet : 'rgba(61,126,240,0.22)',
          },
          shadows.card,
        ]}
      >
        <TextInput
          value={value}
          onChangeText={onChange}
          placeholder={t('placeholder')}
          placeholderTextColor={colors.subtle}
          multiline
          maxLength={4000}
          accessibilityLabel={t('message')}
          onSubmitEditing={onSend}
          blurOnSubmit={Platform.OS === 'web'}
          style={
            {
              flex: 1,
              minHeight: 44,
              maxHeight: 140,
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
          accessibilityLabel={t('send')}
          accessibilityState={{ disabled: !ready }}
          style={[{ width: 44, height: 44, borderRadius: 22, overflow: 'hidden', opacity: ready ? 1 : 0.45 }, ready ? shadows.soft : null]}
        >
          <LinearGradient
            colors={ai ? [...gradients.assistant] : [...gradients.blue]}
            style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="send" size={19} color="#FFFFFF" strokeWidth={2} />
          </LinearGradient>
        </PressableScale>
      </View>
    </View>
  );
}

/** First thing in a conversation: who it's with and what messages are (and aren't) for. */
export function ConversationStart({ name, detail, note }: { name: string; detail: string | null; note: string }) {
  return (
    <Animated.View entering={FadeIn.duration(260)} style={{ alignItems: 'center', gap: 8, paddingTop: 8, paddingBottom: 6 }}>
      <Avatar name={name} size={72} decorative />
      <Text variant="heading" align="center">
        {name}
      </Text>
      {detail ? (
        <Text variant="caption" align="center">
          {detail}
        </Text>
      ) : null}
      <View
        style={{
          marginTop: 4,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          paddingVertical: 9,
          paddingHorizontal: 14,
          borderRadius: 18,
          backgroundColor: 'rgba(255,255,255,0.7)',
          borderWidth: 1,
          borderColor: 'rgba(255,255,255,0.95)',
          maxWidth: 340,
        }}
      >
        <Icon name="chat" size={16} color={colors['blue-deep']} />
        <Text variant="caption" color={colors['ink-soft']} style={{ flexShrink: 1 }}>
          {note}
        </Text>
      </View>
    </Animated.View>
  );
}

/* --- Doctor's AI draft (violet: the AI made it) --------------------------------------------- */

export function DraftButton({ onPress, loading }: { onPress: () => void; loading: boolean }) {
  const { t } = useTranslation('messages');
  return (
    <PressableScale
      onPress={onPress}
      disabled={loading}
      accessibilityRole="button"
      accessibilityLabel={t('draftReply')}
      accessibilityState={{ busy: loading }}
      hitSlop={{ top: 2, bottom: 2 }}
      style={[
        {
          alignSelf: 'flex-start',
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          minHeight: 40,
          minWidth: 44,
          paddingHorizontal: 16,
          borderRadius: 20,
          overflow: 'hidden',
        },
        shadows.violet,
      ]}
    >
      <LinearGradient
        colors={[...gradients.assistantInk]}
        start={{ x: 0.1, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
      />
      {loading ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Icon name="sparkle" size={16} color="#FFFFFF" />}
      <Text variant="label" color="#FFFFFF" style={{ fontFamily: fonts.semibold }}>
        {loading ? t('drafting') : t('draftReply')}
      </Text>
    </PressableScale>
  );
}

/** Under a loaded draft: what it's based on, and a way to throw it away. */
export function DraftSources({ draft, onDiscard }: { draft: ReplyDraft; onDiscard: () => void }) {
  const { t } = useTranslation('messages');
  return (
    <Animated.View
      entering={FadeInDown.duration(220)}
      style={{ backgroundColor: colors['violet-soft'], borderRadius: 20, padding: 10, paddingLeft: 12, gap: 8 }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon name="sparkle" size={15} color={colors['violet-deep']} />
        <Text variant="label" color={colors['violet-deep']} style={{ flex: 1, fontFamily: fonts.semibold }}>
          {t('draftNote')}
        </Text>
        <PressableScale
          onPress={onDiscard}
          accessibilityRole="button"
          accessibilityLabel={t('discardDraft')}
          hitSlop={6}
          style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.7)' }}
        >
          <Icon name="close" size={15} color={colors['violet-deep']} />
        </PressableScale>
      </View>
      {draft.sources.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, alignItems: 'center' }}>
          <Text variant="caption" color={colors['violet-deep']}>
            {t('basedOn')}
          </Text>
          {draft.sources.map((s) => (
            <Chip key={s.label} label={s.title} tone="ai" style={{ backgroundColor: '#FFFFFF' }} />
          ))}
        </ScrollView>
      ) : null}
    </Animated.View>
  );
}
