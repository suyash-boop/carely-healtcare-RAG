import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { AccessibilityInfo, ActivityIndicator, Linking, Modal, ScrollView, View } from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MedicineArt } from '@/components/health/medicine-art';
import { Icon } from '@/components/icons/icon';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { absoluteUrl } from '@/features/clinical/api';
import { remoteImage } from '@/lib/remote-image';
import { useMessageDoctor } from '@/features/messages/api';
import { ErrorNote } from '@/features/visits/components';
import { to12h } from '@/features/visits/format';
import { colors, fonts, gradients, shadows } from '@/theme/tokens';

import type { Pending } from './api';
import { splitCitations, type ChatMessage } from './stream';
import type { SpeechState } from './voice';

type Source = ChatMessage['sources'][number];
type MedicineCard = {
  id: string;
  name: string;
  generic_name: string;
  form: string;
  colour: string | null;
  image_url: string | null;
  image_credit?: string | null;
  image_source_url?: string | null;
  prescription_only: boolean;
  drug_class: string | null;
};
type Booking = {
  doctor_id: string;
  starts_at?: string;
  doctor_name: string;
  specialty_name: string;
  date_label: string;
  time_label: string;
  consultation_type: string;
  status: 'proposed' | 'booked' | 'taken';
  appointment_id?: string;
};
type Emergency = { kind: string; title: string; steps: string[]; numbers: { label: string; number: string }[] };

/* --- Text with citations --------------------------------------------------------------------- */

/** Answer text where [S1] / [R2] become small numbered violet chips you can tap. */
export function AnswerText({ text, order, onCite }: { text: string; order: string[]; onCite?: (label: string) => void }) {
  const { t } = useTranslation('assistant');
  const parts = splitCitations(text);
  return (
    <Text variant="body" style={{ lineHeight: 23 }}>
      {parts.map((p, i) =>
        'text' in p ? (
          <Text key={i} variant="body" style={{ lineHeight: 23 }}>
            {p.text}
          </Text>
        ) : (
          <Text
            key={i}
            onPress={onCite ? () => onCite(p.label) : undefined}
            accessibilityRole="link"
            accessibilityLabel={t('sourceN', { n: order.indexOf(p.label) + 1 })}
            style={{
              fontFamily: fonts.semibold,
              fontSize: 11.5,
              color: colors['violet-deep'],
              backgroundColor: colors['violet-soft'],
            }}
          >
            {` ${order.indexOf(p.label) + 1 || '•'} `}
          </Text>
        ),
      )}
    </Text>
  );
}

/* --- Bubbles ------------------------------------------------------------------------------- */

export function UserBubble({ text, photos = [] }: { text: string; photos?: ChatMessage['attachments'] }) {
  const { t } = useTranslation('assistant');
  return (
    <Animated.View entering={FadeInDown.duration(220)} style={{ alignSelf: 'flex-end', maxWidth: '84%', alignItems: 'flex-end', gap: 6 }}>
      {photos?.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: 6 }}>
          {photos.map((p) => (
            <Image
              key={p.id}
              source={{ uri: absoluteUrl(p.url) ?? undefined }}
              accessibilityLabel={t('photos.yourPhoto')}
              cachePolicy="memory-disk"
              transition={200}
              contentFit="cover"
              style={{ width: photos.length === 1 ? 180 : 96, height: photos.length === 1 ? 180 : 96, borderRadius: 18, borderWidth: 2, borderColor: '#FFFFFF', backgroundColor: colors.lavender }}
            />
          ))}
        </View>
      ) : null}
      <View
        style={{
          backgroundColor: colors.lavender,
          borderRadius: 22,
          borderBottomRightRadius: 6,
          paddingHorizontal: 16,
          paddingVertical: 11,
        }}
      >
        <Text variant="body">{text}</Text>
      </View>
    </Animated.View>
  );
}

/** The assistant's side: a frosted card with a violet edge (violet means the AI made it). */
function AssistantShell({
  children,
  tone = 'ai',
  testID = 'assistant-message',
}: {
  children: React.ReactNode;
  tone?: 'ai' | 'plain' | 'alert';
  testID?: string;
}) {
  const edge = tone === 'alert' ? colors.emergency : tone === 'plain' ? 'rgba(124,108,242,0.35)' : colors.violet;
  return (
    <Animated.View entering={FadeIn.duration(260)} style={{ alignSelf: 'stretch', flexDirection: 'row', gap: 10 }} testID={testID}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{
          width: 30,
          height: 30,
          borderRadius: 15,
          overflow: 'hidden',
          marginTop: 2,
        }}
      >
        <LinearGradient colors={[...gradients.assistant]} style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="sparkle" size={15} color="#FFFFFF" />
        </LinearGradient>
      </View>
      <View
        style={[
          {
            flex: 1,
            backgroundColor: 'rgba(255,255,255,0.86)',
            borderRadius: 22,
            borderTopLeftRadius: 6,
            borderLeftWidth: 3,
            borderLeftColor: edge,
            padding: 14,
            gap: 12,
          },
          shadows.soft,
        ]}
      >
        {children}
      </View>
    </Animated.View>
  );
}

export function AssistantMessage({
  message: m,
  onCite,
  onConfirm,
  confirming,
  confirmingOption,
  onFeedback,
  onEmergency,
  speech,
  onSpeak,
}: {
  message: ChatMessage;
  onCite: (message: ChatMessage, label: string) => void;
  onConfirm: (message: ChatMessage, option?: number) => void;
  confirming: boolean;
  /** Which of several choices is being booked right now. */
  confirmingOption?: number | null;
  onFeedback: (message: ChatMessage, helpful: boolean) => void;
  onEmergency: (e: Emergency) => void;
  /** Read-aloud: left out when voice isn't available. */
  speech?: SpeechState;
  onSpeak?: (message: ChatMessage) => void;
}) {
  const { t } = useTranslation('assistant');
  const meta = m.meta as Record<string, unknown>;
  const listen = onSpeak ? (
    <ListenButton phase={speech?.id === m.id ? speech.phase : null} onPress={() => onSpeak(m)} />
  ) : null;
  if (m.kind === 'emergency') {
    const e = meta.emergency as Emergency;
    return (
      <AssistantShell tone="alert" testID="assistant-emergency">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Icon name="alert" size={18} color={colors.emergency} strokeWidth={2.2} />
          <Text variant="subheading" color={colors.urgent} style={{ flex: 1 }}>
            {e.title}
          </Text>
        </View>
        <Button title={t('showWhatToDo')} variant="secondary" size="md" onPress={() => onEmergency(e)} testID="emergency-show" />
        {listen}
      </AssistantShell>
    );
  }

  if (m.kind === 'booking') {
    return (
      <AssistantShell>
        <Text variant="body">{m.content}</Text>
        {Array.isArray(meta.booking_options) ? (
          <BookingChoices
            choices={meta.booking_options as Booking[]}
            onConfirm={(option) => onConfirm(m, option)}
            confirming={confirmingOption ?? null}
          />
        ) : (
          <BookingCard booking={meta.booking as Booking} onConfirm={() => onConfirm(m)} confirming={confirming} />
        )}
        {listen}
      </AssistantShell>
    );
  }

  if (m.kind === 'abstain') {
    return (
      <AssistantShell tone="plain">
        <Text variant="body">{m.content}</Text>
        <Text variant="caption">{t('abstainNote')}</Text>
        {typeof meta.records_note === 'string' ? <Text variant="caption">{meta.records_note}</Text> : null}
        <Button
          title={t('bookDoctor')}
          size="md"
          icon={<Icon name="calendar" size={16} color="#FFFFFF" />}
          onPress={() => router.push('/visits/book')}
        />
        {listen}
      </AssistantShell>
    );
  }

  if (m.kind === 'answer') {
    const order = (meta.citations as string[]) ?? [];
    const medicines = (meta.medicines as MedicineCard[] | undefined) ?? [];
    const leftOut = (meta.medicines_left_out as { name: string; reason: string }[] | undefined) ?? [];
    return (
      <AssistantShell>
        <AnswerText text={m.content} order={order} onCite={(label) => onCite(m, label)} />
        <AnswerPicture message={m} order={order} onOpen={(label) => onCite(m, label)} />
        {medicines.length ? <MedicineRow items={medicines} /> : null}
        {leftOut.length ? (
          <Text variant="caption">
            {leftOut.map((x) => t('leftOut', { name: x.name.toLowerCase(), reason: x.reason })).join(' ')}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          <Chip
            label={t('checkedAgainst', { count: order.length })}
            tone="ai"
            check
            onPress={() => order[0] && onCite(m, order[0])}
          />
          {typeof meta.personal_note === 'string' ? <Chip label={meta.personal_note} tone="neutral" /> : null}
        </View>
        {typeof meta.records_note === 'string' ? <Text variant="caption">{meta.records_note}</Text> : null}
        <Feedback value={m.helpful} onChange={(v) => onFeedback(m, v)} listen={listen} />
      </AssistantShell>
    );
  }

  return (
    <AssistantShell tone="plain">
      <Text variant="body">{m.content}</Text>
      {meta.open_booking ? (
        <Button title={t('chooseTime')} size="md" variant="secondary" onPress={() => router.push('/visits/book')} />
      ) : null}
      {isDoctorLink(meta.message_doctor) ? <MessageDoctorButton doctor={meta.message_doctor} /> : null}
      {listen}
    </AssistantShell>
  );
}

type DoctorLink = { practitioner_id: string; name: string };

function isDoctorLink(v: unknown): v is DoctorLink {
  return v != null && typeof v === 'object' && typeof (v as DoctorLink).practitioner_id === 'string' && typeof (v as DoctorLink).name === 'string';
}

/** The patient asked for a person: a button straight into a conversation with their doctor. */
function MessageDoctorButton({ doctor }: { doctor: DoctorLink }) {
  const { t } = useTranslation('assistant');
  const message = useMessageDoctor();
  return (
    <View style={{ gap: 8 }}>
      <Button
        title={t('messageDoctor', { name: doctor.name })}
        size="md"
        loading={message.pending}
        icon={<Icon name="chat" size={16} color="#FFFFFF" />}
        onPress={() => message.open(doctor.practitioner_id)}
      />
      <ErrorNote message={message.error} />
    </View>
  );
}

function Feedback({ value, onChange, listen }: { value: boolean | null; onChange: (v: boolean) => void; listen?: ReactNode }) {
  const { t } = useTranslation('assistant');
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      {listen}
      <Text variant="caption" style={{ flex: 1 }}>
        {value == null ? t('helpfulQuestion') : value ? t('helpfulThanks') : t('unhelpfulThanks')}
      </Text>
      {[true, false].map((v) => (
        <PressableScale
          key={String(v)}
          onPress={() => onChange(v)}
          accessibilityRole="button"
          accessibilityState={{ selected: value === v }}
          accessibilityLabel={v ? t('helpful') : t('notHelpful')}
          hitSlop={5}
          style={{
            width: 34,
            height: 34,
            borderRadius: 17,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: value === v ? colors['violet-soft'] : '#F2F4F7',
          }}
        >
          <View style={v ? undefined : { transform: [{ rotate: '180deg' }] }}>
            <Icon name="thumbUp" size={16} color={value === v ? colors['violet-deep'] : colors.subtle} />
          </View>
        </PressableScale>
      ))}
    </View>
  );
}

function MedicineRow({ items }: { items: MedicineCard[] }) {
  const { t } = useTranslation('assistant');
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
      {items.map((m) => (
        <View
          key={m.id}
          accessible
          accessibilityLabel={`${m.name}, ${m.prescription_only ? t('prescriptionNeeded') : t('overTheCounter')}`}
          style={{ width: 176, backgroundColor: '#FFFFFF', borderRadius: 18, padding: 8, gap: 8, borderWidth: 1, borderColor: colors.line }}
        >
          {m.image_url ? (
            <Image
              source={remoteImage(m.image_url)}
              contentFit="cover"
              cachePolicy="memory-disk"
              transition={200}
              recyclingKey={m.image_url}
              accessibilityElementsHidden
              importantForAccessibility="no"
              style={{ width: '100%', height: 112, borderRadius: 12, backgroundColor: '#F2F4F7' }}
            />
          ) : (
            <View style={{ paddingTop: 2, paddingLeft: 2 }}>
              <MedicineArt form={m.form} colour={m.colour} size={48} />
            </View>
          )}
          <View style={{ gap: 6, paddingHorizontal: 2, paddingBottom: 2 }}>
            <Text variant="label" color={colors.ink} numberOfLines={2} style={{ fontFamily: fonts.semibold }}>
              {m.name}
            </Text>
            <Chip
              label={m.prescription_only ? t('prescriptionNeeded') : t('overTheCounter')}
              tone={m.prescription_only ? 'prescription' : 'otc'}
            />
            {m.image_credit ? <Credit text={m.image_credit} url={m.image_source_url} /> : null}
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

/** "Photo: author, licence" for a freely licensed picture; tapping opens its source page. */
function Credit({ text, url }: { text: string; url?: string | null }) {
  const { t } = useTranslation('assistant');
  const label = (
    <Text variant="caption" numberOfLines={1} style={{ fontSize: 10.5, lineHeight: 14, color: colors.subtle }}>
      {text}
    </Text>
  );
  if (!url) return label;
  return (
    <PressableScale
      onPress={() => void Linking.openURL(url)}
      accessibilityRole="link"
      accessibilityLabel={text}
      accessibilityHint={t('imageSource')}
      hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
    >
      {label}
    </PressableScale>
  );
}

/** The picture from the first cited guide or leaflet that has one: a real, credited image
 * that makes the answer easier to follow. Tapping it opens that source. */
function AnswerPicture({ message, order, onOpen }: { message: ChatMessage; order: string[]; onOpen: (label: string) => void }) {
  const source = order
    .map((label) => message.sources.find((s) => s.label === label))
    .find((s) => s?.kind === 'passage' && s.image_url);
  if (!source?.image_url) return null;
  return (
    <View style={{ gap: 6 }}>
      <PressableScale
        onPress={() => onOpen(source.label)}
        accessibilityRole="imagebutton"
        accessibilityLabel={source.image_alt ?? source.title}
        accessibilityHint={source.title}
      >
        <Image
          source={remoteImage(source.image_url)}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={250}
          style={{ width: '100%', aspectRatio: 16 / 10, borderRadius: 18, backgroundColor: '#F2F4F7' }}
        />
      </PressableScale>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Icon name="document" size={13} color={colors['violet-deep']} />
        <Text variant="caption" numberOfLines={1} style={{ flexShrink: 1, color: colors['ink-soft'], fontFamily: fonts.semibold }}>
          {source.title}
        </Text>
      </View>
      {source.image_credit ? <Credit text={source.image_credit} url={source.image_source_url} /> : null}
    </View>
  );
}

/** Small flat pill for actions inside cards (the big Button is for screens). */
function Pill({
  title,
  onPress,
  dark,
  loading,
  disabled,
}: {
  title: string;
  onPress: () => void;
  dark?: boolean;
  loading?: boolean;
  disabled?: boolean;
}) {
  return (
    <PressableScale
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: !!(disabled || loading), busy: !!loading }}
      hitSlop={{ top: 3, bottom: 3 }}
      style={{
        minHeight: 38,
        paddingHorizontal: 16,
        borderRadius: 19,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: dark ? colors.ink : '#F2F4F7',
        opacity: disabled ? 0.5 : 1,
      }}
    >
      {loading ? (
        <ActivityIndicator size="small" color={dark ? '#FFFFFF' : colors.ink} />
      ) : (
        <Text variant="label" color={dark ? '#FFFFFF' : colors.ink} maxFontSizeMultiplier={1.4} style={{ fontFamily: fonts.semibold, fontSize: 13.5 }}>
          {title}
        </Text>
      )}
    </PressableScale>
  );
}

function DateStub({ label, booked, compact }: { label: string; booked: boolean; compact?: boolean }) {
  const [weekday, day, month] = label.split(' ');
  const ink = booked ? colors['mint-deep'] : colors['blue-deep'];
  return (
    <LinearGradient
      colors={booked ? ['#D7F2E4', '#B5E6CC'] : ['#DCEBFF', '#BCD5FF']}
      style={{
        width: compact ? 52 : 64,
        borderRadius: compact ? 14 : 0,
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: compact ? 6 : 10,
      }}
    >
      <Text variant="caption" color={ink} maxFontSizeMultiplier={1.3} style={{ fontSize: 11 }}>
        {weekday}
      </Text>
      <Text variant="number" color={ink} maxFontSizeMultiplier={1.2} style={compact ? { fontSize: 18, lineHeight: 22 } : undefined}>
        {day}
      </Text>
      <Text variant="caption" color={ink} maxFontSizeMultiplier={1.3} style={{ fontSize: 11 }}>
        {month}
      </Text>
    </LinearGradient>
  );
}

function BookingCard({ booking: b, onConfirm, confirming }: { booking: Booking; onConfirm: () => void; confirming: boolean }) {
  const { t } = useTranslation(['assistant', 'common']);
  const kind = (b.consultation_type === 'video' ? t('common:videoCall') : t('common:inPerson')).toLowerCase();
  const otherTimes = () => router.push({ pathname: '/visits/book/[doctorId]', params: { doctorId: b.doctor_id } });
  return (
    <View style={{ borderRadius: 20, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: colors.line, overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row' }}>
        <DateStub label={b.date_label} booked={b.status === 'booked'} />
        <View style={{ flex: 1, paddingHorizontal: 12, paddingVertical: 10, gap: 6 }}>
          <Text variant="subheading">{to12h(b.time_label)}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Avatar name={b.doctor_name} size={26} ring={false} />
            <View style={{ flex: 1 }}>
              <Text variant="label" color={colors.ink} numberOfLines={1}>
                {b.doctor_name}
              </Text>
              <Text variant="caption" numberOfLines={1}>
                {b.specialty_name}, {kind}
              </Text>
            </View>
          </View>
        </View>
      </View>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          padding: 10,
          borderTopWidth: 1,
          borderTopColor: colors.line,
        }}
      >
        {b.status === 'booked' ? (
          <>
            <View style={{ flexShrink: 1 }}>
              <Chip label={t('booked')} tone="verified" check />
            </View>
            {b.appointment_id ? (
              <Pill title={t('seeVisit')} onPress={() => router.push({ pathname: '/visits/[id]', params: { id: b.appointment_id! } })} />
            ) : null}
          </>
        ) : b.status === 'taken' ? (
          <>
            <View style={{ flexShrink: 1 }}>
              <Chip label={t('taken')} tone="today" />
            </View>
            <Pill title={t('otherTimes')} onPress={otherTimes} dark />
          </>
        ) : (
          <>
            <Pill title={t('otherTimes')} onPress={otherTimes} />
            <Pill title={t('confirmBooking')} onPress={onConfirm} loading={confirming} dark />
          </>
        )}
      </View>
    </View>
  );
}

/** Several choices (other doctors, or other times with one doctor): book one with a tap. */
function BookingChoices({
  choices,
  onConfirm,
  confirming,
}: {
  choices: Booking[];
  onConfirm: (option: number) => void;
  confirming: number | null;
}) {
  const { t } = useTranslation(['assistant', 'common']);
  const bookedAt = choices.findIndex((c) => c.status === 'booked');
  return (
    <View style={{ borderRadius: 20, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: colors.line, overflow: 'hidden' }}>
      {choices.map((c, i) => {
        const kind = (c.consultation_type === 'video' ? t('common:videoCall') : t('common:inPerson')).toLowerCase();
        const booked = c.status === 'booked';
        const other = bookedAt !== -1 && !booked;
        return (
          <View
            key={`${c.doctor_id}-${c.starts_at}`}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              padding: 10,
              borderTopWidth: i ? 1 : 0,
              borderTopColor: colors.line,
              opacity: other ? 0.45 : 1,
            }}
          >
            <DateStub label={c.date_label} booked={booked} compact />
            <View style={{ flex: 1, gap: 1 }}>
              <Text variant="label" color={colors.ink} style={{ fontFamily: fonts.semibold }} numberOfLines={1}>
                {to12h(c.time_label)}
              </Text>
              <Text variant="caption" color={colors['ink-soft']} numberOfLines={1}>
                {c.doctor_name}
              </Text>
              <Text variant="caption" numberOfLines={1}>
                {c.specialty_name}, {kind}
              </Text>
            </View>
            {booked ? (
              c.appointment_id ? (
                <Pill title={t('seeVisit')} onPress={() => router.push({ pathname: '/visits/[id]', params: { id: c.appointment_id! } })} />
              ) : (
                <Chip label={t('bookedShort')} tone="verified" check />
              )
            ) : c.status === 'taken' ? (
              <Chip label={t('takenShort')} tone="today" />
            ) : bookedAt === -1 ? (
              <Pill title={t('book')} onPress={() => onConfirm(i)} loading={confirming === i} disabled={confirming != null} dark />
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

/* --- While the reply is being written ------------------------------------------------------- */

function Dots() {
  const t = useSharedValue(0);
  const reduceMotion = useReducedMotion();
  useEffect(() => {
    // Still dots with reduced motion; the stage text below says what's happening.
    t.value = reduceMotion ? 1 : withRepeat(withTiming(1, { duration: 900 }), -1, true);
  }, [t, reduceMotion]);
  const style = useAnimatedStyle(() => ({ opacity: 0.35 + t.value * 0.65 }));
  return (
    <Animated.View style={[{ flexDirection: 'row', gap: 4 }, style]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {[0, 1, 2].map((i) => (
        <View key={i} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.violet }} />
      ))}
    </Animated.View>
  );
}

export function PendingMessage({ pending }: { pending: Pending }) {
  const { t } = useTranslation('assistant');
  const checking = pending.stage === 'checking';
  return (
    <AssistantShell testID="assistant-pending">
      {pending.text ? (
        <View style={{ opacity: checking ? 0.75 : 1 }}>
          <AnswerText text={pending.text} order={[...new Set(pending.text.match(/\[(?:S|R)\d+\]/g)?.map((x) => x.slice(1, -1)) ?? [])]} />
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }} accessibilityLiveRegion="polite">
        <Dots />
        <Text variant="caption" color={colors['violet-deep']} style={{ flex: 1 }}>
          {t(`stage.${pending.stage}`)}
          {pending.stage === 'writing' && pending.sources ? ` ${t('sourcesFound', { count: pending.sources })}` : ''}
        </Text>
      </View>
    </AssistantShell>
  );
}

/* --- Read aloud ---------------------------------------------------------------------------- */

/** "Listen" pill: a speaker while idle, a spinner while the audio is made, moving bars while playing. */
function ListenButton({ phase, onPress }: { phase: 'loading' | 'playing' | null; onPress: () => void }) {
  const { t } = useTranslation('assistant');
  const playing = phase === 'playing';
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={phase ? t('stopReading') : t('readAloud')}
      accessibilityState={{ busy: phase === 'loading' }}
      hitSlop={{ top: 5, bottom: 5, left: 2, right: 2 }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        gap: 7,
        minHeight: 34,
        paddingHorizontal: 12,
        borderRadius: 17,
        overflow: 'hidden',
        backgroundColor: playing ? undefined : colors['violet-soft'],
      }}
    >
      {playing ? <LinearGradient colors={[...gradients.assistantInk]} style={{ position: 'absolute', inset: 0 }} /> : null}
      {phase === 'loading' ? (
        <ActivityIndicator size="small" color={colors['violet-deep']} />
      ) : playing ? (
        <SoundBars />
      ) : (
        <Icon name="speaker" size={16} color={colors['violet-deep']} strokeWidth={2} />
      )}
      <Text variant="label" color={playing ? '#FFFFFF' : colors['violet-deep']} maxFontSizeMultiplier={1.4} style={{ fontSize: 13 }}>
        {phase === 'loading' ? t('gettingAudio') : playing ? t('stop') : t('listen')}
      </Text>
    </PressableScale>
  );
}

function SoundBars() {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, height: 16 }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {[0, 1, 2, 3].map((i) => (
        <SoundBar key={i} delay={i * 120} />
      ))}
    </View>
  );
}

function SoundBar({ delay }: { delay: number }) {
  const h = useSharedValue(0.35);
  const reduceMotion = useReducedMotion();
  useEffect(() => {
    if (reduceMotion) {
      // Still bars of different heights: reads as "playing" without moving.
      h.value = 0.45 + (delay / 360) * 0.5;
      return;
    }
    const t = setTimeout(() => {
      h.value = withRepeat(withTiming(1, { duration: 380 }), -1, true);
    }, delay);
    return () => clearTimeout(t);
  }, [delay, h, reduceMotion]);
  const style = useAnimatedStyle(() => ({ height: 16 * h.value }));
  return <Animated.View style={[{ width: 3, borderRadius: 2, backgroundColor: '#FFFFFF' }, style]} />;
}

/* --- Sources ------------------------------------------------------------------------------- */

export function SourceSheet({ message, label, onClose }: { message: ChatMessage | null; label: string | null; onClose: () => void }) {
  const { t } = useTranslation('assistant');
  return (
    <Sheet visible={message != null} onClose={onClose} title={t('sources')}>
      {/* Keyed so each opening starts on the source that was tapped. */}
      {message ? <SourceTabs key={`${message.id}-${label}`} message={message} initial={label} /> : null}
    </Sheet>
  );
}

function SourceTabs({ message, initial }: { message: ChatMessage; initial: string | null }) {
  const { t } = useTranslation('assistant');
  const order = ((message.meta as Record<string, unknown>).citations as string[]) ?? [];
  const cited = message.sources.filter((s) => s.cited);
  const [current, setCurrent] = useState(initial);
  const source = cited.find((s) => s.label === current) ?? cited[0];
  if (!source) return <Text variant="body">{t('noSources')}</Text>;
  return (
    <View style={{ gap: 12 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {cited
          .slice()
          .sort((a, b) => order.indexOf(a.label) - order.indexOf(b.label))
          .map((s) => (
            <Chip
              key={s.label}
              label={`${order.indexOf(s.label) + 1}. ${sourceName(s)}`}
              tone={s.label === source.label ? 'ai' : 'neutral'}
              selected={s.label === source.label}
              onPress={() => setCurrent(s.label)}
            />
          ))}
      </ScrollView>
      <SourceBody source={source} />
    </View>
  );
}

/** Short name for a source tab: the section it came from, else the document. */
function sourceName(s: Source): string {
  const name = s.kind === 'record' ? s.title : (s.heading?.split(' > ').pop() ?? s.title);
  return name.length > 28 ? `${name.slice(0, 27)}…` : name;
}

const COLLECTIONS = ['hospital', 'drugs', 'guidelines', 'patient_docs'] as const;

function SourceBody({ source: s }: { source: Source }) {
  const { t } = useTranslation('assistant');
  const known = COLLECTIONS.find((c) => c === s.collection);
  if (s.kind === 'photo') {
    return (
      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Icon name="image" size={18} color={colors['violet-deep']} />
          <Text variant="subheading" style={{ flex: 1 }}>
            {s.title}
          </Text>
        </View>
        {s.image_url ? (
          <Image
            source={{ uri: absoluteUrl(s.image_url) ?? undefined }}
            accessibilityLabel={s.title}
            contentFit="contain"
            cachePolicy="memory-disk"
            transition={200}
            style={{ width: '100%', height: 300, borderRadius: 18, backgroundColor: '#F6F4FF' }}
          />
        ) : null}
      </View>
    );
  }
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon name={s.kind === 'record' ? 'user' : 'document'} size={18} color={colors['violet-deep']} />
        <Text variant="subheading" style={{ flex: 1 }}>
          {s.title}
        </Text>
      </View>
      <Text variant="caption">
        {s.kind === 'record' ? t('fromRecord') : [known ? t(`collection.${known}`) : s.collection, s.heading].filter(Boolean).join(', ')}
      </Text>
      {s.image_url ? (
        <View style={{ gap: 4 }}>
          <Image
            source={remoteImage(s.image_url)}
            accessibilityLabel={s.image_alt ?? s.title}
            contentFit="cover"
            cachePolicy="memory-disk"
            transition={200}
            style={{ width: '100%', aspectRatio: 16 / 9, borderRadius: 16, backgroundColor: '#F2F4F7' }}
          />
          {s.image_credit ? <Credit text={s.image_credit} url={s.image_source_url} /> : null}
        </View>
      ) : null}
      <ScrollView style={{ maxHeight: 300 }}>
        <View style={{ backgroundColor: '#F6F4FF', borderRadius: 16, padding: 14 }}>
          <Text variant="body" color={colors['ink-soft']}>
            {s.text}
          </Text>
        </View>
      </ScrollView>
    </View>
  );
}

/* --- Emergency ----------------------------------------------------------------------------- */

/** Replaces everything until dismissed: what to do now, and buttons that call for help. */
const NUMBER_NAMES = { '108': 'ambulance', '112': 'emergency', '14416': 'teleManas' } as const;

export function EmergencyTakeover({ emergency: e, onClose }: { emergency: Emergency | null; onClose: () => void }) {
  const { t } = useTranslation('assistant');
  const insets = useSafeAreaInsets();
  const numberName = (n: { label: string; number: string }) => {
    const key = NUMBER_NAMES[n.number as keyof typeof NUMBER_NAMES];
    return key ? t(`numbers.${key}`) : n.label;
  };
  const title = e?.title;
  // Said straight away (not queued): this is the one thing that must interrupt.
  useEffect(() => {
    if (title) AccessibilityInfo.announceForAccessibility(title);
  }, [title]);
  return (
    <Modal visible={e != null} animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      {e ? (
        <LinearGradient colors={[...gradients.emergency]} style={{ flex: 1 }} accessibilityViewIsModal testID="emergency-takeover">
          <ScrollView
            contentContainerStyle={{ paddingTop: insets.top + 28, paddingBottom: insets.bottom + 28, paddingHorizontal: 22, gap: 20 }}
          >
            <View
              style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}
              importantForAccessibility="no-hide-descendants"
              accessibilityElementsHidden
            >
              <Icon name="alert" size={32} color="#FFFFFF" strokeWidth={2.2} />
            </View>
            <Text variant="display" color="#FFFFFF" accessibilityRole="header" testID="emergency-title">
              {e.title}
            </Text>
            <View style={{ gap: 12 }}>
              {e.steps.map((step, i) => (
                <View key={step} style={{ flexDirection: 'row', gap: 12 }} accessible accessibilityLabel={`${i + 1}. ${step}`}>
                  <View
                    style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}
                  >
                    <Text variant="label" color={colors.urgent} style={{ fontFamily: fonts.bold }}>
                      {i + 1}
                    </Text>
                  </View>
                  <Text variant="bodyMedium" color="#FFFFFF" style={{ flex: 1, fontSize: 16, lineHeight: 23 }}>
                    {step}
                  </Text>
                </View>
              ))}
            </View>
            <View style={{ gap: 10, marginTop: 6 }}>
              {e.numbers.map((n, i) => (
                <PressableScale
                  key={n.number}
                  onPress={() => Linking.openURL(`tel:${n.number}`)}
                  accessibilityRole="button"
                  accessibilityLabel={t('call', { label: numberName(n), number: n.number })}
                  testID={`emergency-call-${n.number}`}
                  style={[
                    {
                      minHeight: i === 0 ? 62 : 54,
                      paddingHorizontal: 16,
                      paddingVertical: 8,
                      borderRadius: 31,
                      backgroundColor: i === 0 ? '#FFFFFF' : 'rgba(255,255,255,0.16)',
                      borderWidth: i === 0 ? 0 : 1.5,
                      borderColor: 'rgba(255,255,255,0.7)',
                      flexDirection: 'row',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 10,
                    },
                    i === 0 ? shadows.raised : null,
                  ]}
                >
                  <Icon name="phone" size={22} color={i === 0 ? colors.urgent : '#FFFFFF'} />
                  <Text variant="subheading" color={i === 0 ? colors.urgent : '#FFFFFF'} style={{ fontSize: 18, flexShrink: 1, textAlign: 'center' }}>
                    {t('call', { label: numberName(n), number: n.number })}
                  </Text>
                </PressableScale>
              ))}
            </View>
            <PressableScale
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={t('imSafe')}
              testID="emergency-safe"
              style={{ alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingVertical: 12, paddingHorizontal: 18 }}
            >
              <Text variant="label" color="rgba(255,255,255,0.9)" style={{ textDecorationLine: 'underline' }}>
                {t('imSafe')}
              </Text>
            </PressableScale>
          </ScrollView>
        </LinearGradient>
      ) : null}
    </Modal>
  );
}
