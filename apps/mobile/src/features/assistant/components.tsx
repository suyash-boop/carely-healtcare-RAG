import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Modal, ScrollView, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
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
import { to12h } from '@/features/visits/format';
import { colors, fonts, gradients, shadows } from '@/theme/tokens';

import type { Pending } from './api';
import { splitCitations, STAGE_LABEL, type ChatMessage } from './stream';

type Source = ChatMessage['sources'][number];
type MedicineCard = {
  id: string;
  name: string;
  generic_name: string;
  form: string;
  colour: string | null;
  image_url: string | null;
  prescription_only: boolean;
  drug_class: string | null;
};
type Booking = {
  doctor_id: string;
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
            accessibilityLabel={`Source ${order.indexOf(p.label) + 1}`}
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

export function UserBubble({ text }: { text: string }) {
  return (
    <Animated.View entering={FadeInDown.duration(220)} style={{ alignSelf: 'flex-end', maxWidth: '84%' }}>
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
function AssistantShell({ children, tone = 'ai' }: { children: React.ReactNode; tone?: 'ai' | 'plain' | 'alert' }) {
  const edge = tone === 'alert' ? colors.emergency : tone === 'plain' ? 'rgba(124,108,242,0.35)' : colors.violet;
  return (
    <Animated.View entering={FadeIn.duration(260)} style={{ alignSelf: 'stretch', flexDirection: 'row', gap: 10 }}>
      <View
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
  onFeedback,
  onEmergency,
}: {
  message: ChatMessage;
  onCite: (message: ChatMessage, label: string) => void;
  onConfirm: (message: ChatMessage) => void;
  confirming: boolean;
  onFeedback: (message: ChatMessage, helpful: boolean) => void;
  onEmergency: (e: Emergency) => void;
}) {
  const meta = m.meta as Record<string, unknown>;
  if (m.kind === 'emergency') {
    const e = meta.emergency as Emergency;
    return (
      <AssistantShell tone="alert">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Icon name="alert" size={18} color={colors.emergency} strokeWidth={2.2} />
          <Text variant="subheading" color={colors.urgent} style={{ flex: 1 }}>
            {e.title}
          </Text>
        </View>
        <Button title="Show what to do" variant="secondary" size="md" onPress={() => onEmergency(e)} />
      </AssistantShell>
    );
  }

  if (m.kind === 'booking') {
    return (
      <AssistantShell>
        <Text variant="body">{m.content}</Text>
        <BookingCard booking={meta.booking as Booking} onConfirm={() => onConfirm(m)} confirming={confirming} />
      </AssistantShell>
    );
  }

  if (m.kind === 'abstain') {
    return (
      <AssistantShell tone="plain">
        <Text variant="body">{m.content}</Text>
        <Text variant="caption">
          I only answer from the hospital’s checked information and your records. A doctor can help with this.
        </Text>
        {typeof meta.records_note === 'string' ? <Text variant="caption">{meta.records_note}</Text> : null}
        <Button
          title="Book a doctor"
          size="md"
          icon={<Icon name="calendar" size={16} color="#FFFFFF" />}
          onPress={() => router.push('/visits/book')}
        />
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
        {medicines.length ? <MedicineRow items={medicines} /> : null}
        {leftOut.length ? (
          <Text variant="caption">
            {leftOut.map((x) => `I left out ${x.name.toLowerCase()} because ${x.reason}.`).join(' ')}
          </Text>
        ) : null}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          <Chip
            label={`Checked against ${order.length} ${order.length === 1 ? 'source' : 'sources'}`}
            tone="ai"
            check
            onPress={() => order[0] && onCite(m, order[0])}
          />
          {typeof meta.personal_note === 'string' ? <Chip label={meta.personal_note} tone="neutral" /> : null}
        </View>
        {typeof meta.records_note === 'string' ? <Text variant="caption">{meta.records_note}</Text> : null}
        <Feedback value={m.helpful} onChange={(v) => onFeedback(m, v)} />
      </AssistantShell>
    );
  }

  return (
    <AssistantShell tone="plain">
      <Text variant="body">{m.content}</Text>
      {meta.open_booking ? (
        <Button title="Choose a time" size="md" variant="secondary" onPress={() => router.push('/visits/book')} />
      ) : null}
    </AssistantShell>
  );
}

function Feedback({ value, onChange }: { value: boolean | null; onChange: (v: boolean) => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <Text variant="caption" style={{ flex: 1 }}>
        {value == null ? 'Was this helpful?' : value ? 'Thanks for telling us.' : 'Thanks. We’ll use this to improve.'}
      </Text>
      {[true, false].map((v) => (
        <PressableScale
          key={String(v)}
          onPress={() => onChange(v)}
          accessibilityRole="button"
          accessibilityState={{ selected: value === v }}
          accessibilityLabel={v ? 'Helpful' : 'Not helpful'}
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
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
      {items.map((m) => (
        <View
          key={m.id}
          accessible
          accessibilityLabel={`${m.name}, ${m.prescription_only ? 'prescription needed' : 'over the counter'}`}
          style={{ width: 168, backgroundColor: '#FFFFFF', borderRadius: 18, padding: 10, gap: 8, borderWidth: 1, borderColor: colors.line }}
        >
          <MedicineArt form={m.form} colour={m.colour} imageUrl={absoluteUrl(m.image_url)} size={48} />
          <Text variant="label" color={colors.ink} numberOfLines={2} style={{ fontFamily: fonts.semibold }}>
            {m.name}
          </Text>
          <Chip
            label={m.prescription_only ? 'Prescription needed' : 'Over the counter'}
            tone={m.prescription_only ? 'prescription' : 'otc'}
          />
        </View>
      ))}
    </ScrollView>
  );
}

function BookingCard({ booking: b, onConfirm, confirming }: { booking: Booking; onConfirm: () => void; confirming: boolean }) {
  const [weekday, day, month] = b.date_label.split(' ');
  return (
    <View style={{ borderRadius: 20, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: colors.line, overflow: 'hidden' }}>
      <View style={{ flexDirection: 'row' }}>
        <LinearGradient
          colors={b.status === 'booked' ? ['#D7F2E4', '#B5E6CC'] : ['#DCEBFF', '#BCD5FF']}
          style={{ width: 72, alignItems: 'center', justifyContent: 'center', paddingVertical: 12 }}
        >
          <Text variant="caption" color={colors['blue-deep']}>
            {weekday}
          </Text>
          <Text variant="number" color={colors['blue-deep']}>
            {day}
          </Text>
          <Text variant="caption" color={colors['blue-deep']}>
            {month}
          </Text>
        </LinearGradient>
        <View style={{ flex: 1, padding: 12, gap: 6 }}>
          <Text variant="subheading">{to12h(b.time_label)}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Avatar name={b.doctor_name} size={28} ring={false} />
            <View style={{ flex: 1 }}>
              <Text variant="label" color={colors.ink} numberOfLines={1}>
                {b.doctor_name}
              </Text>
              <Text variant="caption" numberOfLines={1}>
                {b.specialty_name}, {b.consultation_type === 'video' ? 'video call' : 'in person'}
              </Text>
            </View>
          </View>
        </View>
      </View>
      <View style={{ padding: 12, paddingTop: 0, gap: 8 }}>
        {b.status === 'booked' ? (
          <>
            <Chip label="Booked. We’ve emailed you a confirmation." tone="verified" check size="md" />
            {b.appointment_id ? (
              <Button
                title="See the visit"
                variant="secondary"
                size="md"
                onPress={() => router.push({ pathname: '/visits/[id]', params: { id: b.appointment_id! } })}
              />
            ) : null}
          </>
        ) : b.status === 'taken' ? (
          <>
            <Chip label="Someone took this time just now" tone="today" size="md" />
            <Button
              title="Choose another time"
              size="md"
              onPress={() => router.push({ pathname: '/visits/book/[doctorId]', params: { doctorId: b.doctor_id } })}
            />
          </>
        ) : (
          <View style={{ gap: 6 }}>
            <Button title="Confirm booking" size="md" fullWidth loading={confirming} onPress={onConfirm} />
            <Button
              title="Choose another time"
              variant="ghost"
              size="md"
              fullWidth
              onPress={() => router.push({ pathname: '/visits/book/[doctorId]', params: { doctorId: b.doctor_id } })}
            />
          </View>
        )}
      </View>
    </View>
  );
}

/* --- While the reply is being written ------------------------------------------------------- */

function Dots() {
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = withRepeat(withTiming(1, { duration: 900 }), -1, true);
  }, [t]);
  const style = useAnimatedStyle(() => ({ opacity: 0.35 + t.value * 0.65 }));
  return (
    <Animated.View style={[{ flexDirection: 'row', gap: 4 }, style]}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.violet }} />
      ))}
    </Animated.View>
  );
}

export function PendingMessage({ pending }: { pending: Pending }) {
  const checking = pending.stage === 'checking';
  return (
    <AssistantShell>
      {pending.text ? (
        <View style={{ opacity: checking ? 0.75 : 1 }}>
          <AnswerText text={pending.text} order={[...new Set(pending.text.match(/\[(?:S|R)\d+\]/g)?.map((x) => x.slice(1, -1)) ?? [])]} />
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }} accessibilityLiveRegion="polite">
        <Dots />
        <Text variant="caption" color={colors['violet-deep']} style={{ flex: 1 }}>
          {STAGE_LABEL[pending.stage]}
          {pending.stage === 'writing' && pending.sources ? ` ${pending.sources} sources found.` : ''}
        </Text>
      </View>
    </AssistantShell>
  );
}

/* --- Sources ------------------------------------------------------------------------------- */

const COLLECTION: Record<string, string> = {
  hospital: 'Hospital information',
  drugs: 'Medicine information',
  guidelines: 'Clinical guidelines',
  patient_docs: 'Your uploaded report',
};

export function SourceSheet({ message, label, onClose }: { message: ChatMessage | null; label: string | null; onClose: () => void }) {
  return (
    <Sheet visible={message != null} onClose={onClose} title="Sources">
      {/* Keyed so each opening starts on the source that was tapped. */}
      {message ? <SourceTabs key={`${message.id}-${label}`} message={message} initial={label} /> : null}
    </Sheet>
  );
}

function SourceTabs({ message, initial }: { message: ChatMessage; initial: string | null }) {
  const order = ((message.meta as Record<string, unknown>).citations as string[]) ?? [];
  const cited = message.sources.filter((s) => s.cited);
  const [current, setCurrent] = useState(initial);
  const source = cited.find((s) => s.label === current) ?? cited[0];
  if (!source) return <Text variant="body">No sources.</Text>;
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

function SourceBody({ source: s }: { source: Source }) {
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon name={s.kind === 'record' ? 'user' : 'document'} size={18} color={colors['violet-deep']} />
        <Text variant="subheading" style={{ flex: 1 }}>
          {s.title}
        </Text>
      </View>
      <Text variant="caption">
        {s.kind === 'record' ? 'From your health record' : [COLLECTION[s.collection ?? ''] ?? s.collection, s.heading].filter(Boolean).join(', ')}
      </Text>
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
export function EmergencyTakeover({ emergency: e, onClose }: { emergency: Emergency | null; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={e != null} animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      {e ? (
        <LinearGradient colors={[...gradients.emergency]} style={{ flex: 1 }}>
          <ScrollView
            contentContainerStyle={{ paddingTop: insets.top + 28, paddingBottom: insets.bottom + 28, paddingHorizontal: 22, gap: 20 }}
          >
            <View
              style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: 'rgba(255,255,255,0.18)', alignItems: 'center', justifyContent: 'center' }}
            >
              <Icon name="alert" size={32} color="#FFFFFF" strokeWidth={2.2} />
            </View>
            <Text variant="display" color="#FFFFFF" accessibilityRole="header">
              {e.title}
            </Text>
            <View style={{ gap: 12 }}>
              {e.steps.map((step, i) => (
                <View key={step} style={{ flexDirection: 'row', gap: 12 }}>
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
                  accessibilityLabel={`Call ${n.label}, ${n.number}`}
                  style={[
                    {
                      height: i === 0 ? 62 : 54,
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
                  <Text variant="subheading" color={i === 0 ? colors.urgent : '#FFFFFF'} style={{ fontSize: 18 }}>
                    Call {n.label} {n.number}
                  </Text>
                </PressableScale>
              ))}
            </View>
            <PressableScale
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="I'm safe, go back to the chat"
              style={{ alignSelf: 'center', paddingVertical: 12, paddingHorizontal: 18 }}
            >
              <Text variant="label" color="rgba(255,255,255,0.9)" style={{ textDecorationLine: 'underline' }}>
                I’m safe. Go back to the chat
              </Text>
            </PressableScale>
          </ScrollView>
        </LinearGradient>
      ) : null}
    </Modal>
  );
}
