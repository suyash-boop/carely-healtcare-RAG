import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import Animated, { FadeIn, FadeInDown } from 'react-native-reanimated';

import { Icon } from '@/components/icons/icon';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Text } from '@/components/ui/text';
import { ClinicScreen, PatientStrip, Section } from '@/features/clinical/components';
import {
  useEscalation,
  useHandleEscalation,
  useMessagePatient,
  type ChatLine,
  type Escalation,
} from '@/features/copilot/api';
import { CopilotMark, ESCALATION_KIND } from '@/features/copilot/components';
import { EmptyNote, ErrorNote } from '@/features/visits/components';
import { colors, fonts, gradients, shadows } from '@/theme/tokens';
import { clock12h } from '@/features/visits/format';

export default function AlertDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const detail = useEscalation(id);
  const handle = useHandleEscalation();
  const message = useMessagePatient();

  if (detail.isPending) {
    return (
      <ClinicScreen>
        <ActivityIndicator color={colors.violet} style={{ marginTop: 40 }} />
      </ClinicScreen>
    );
  }
  if (detail.isError) {
    return (
      <ClinicScreen>
        <EmptyNote
          title="Couldn't open this alert"
          body={detail.error.message}
          action={<Button title="Try again" variant="secondary" size="md" onPress={() => detail.refetch()} />}
        />
      </ClinicScreen>
    );
  }

  const { escalation: e, transcript, transcript_hidden: hidden } = detail.data;
  const handled = e.status === 'handled';

  return (
    <ClinicScreen
      pinned={<PatientStrip patient={e.patient} />}
      right={handled ? <Chip label="Handled" tone="verified" check size="md" /> : <Chip label="Open" tone={ESCALATION_KIND[e.kind].tone} dot size="md" />}
      footer={
        <>
          <ErrorNote message={handle.error?.message ?? message.error?.message} />
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button
              title="Open patient"
              variant="secondary"
              size="md"
              style={{ flex: 1 }}
              icon={<Icon name="user" size={16} color={colors.ink} />}
              onPress={() => router.push({ pathname: '/clinic/patient/[id]', params: { id: e.patient.id } })}
            />
            <Button
              title="Message"
              variant="secondary"
              size="md"
              style={{ flex: 1 }}
              loading={message.isPending}
              icon={<Icon name="chat" size={16} color={colors.ink} />}
              accessibilityHint={`Opens your conversation with ${e.patient.full_name}`}
              onPress={() => message.mutate({ patientId: e.patient.id, threadId: e.thread_id })}
            />
          </View>
          {handled ? null : (
            <Button
              title="Mark as handled"
              icon={<Icon name="check" size={18} color="#FFFFFF" strokeWidth={2.4} />}
              loading={handle.isPending}
              onPress={() => handle.mutate(e.id, { onSuccess: () => (router.canGoBack() ? router.back() : router.replace('/doctor/copilot')) })}
            />
          )}
        </>
      }
    >
      <WhatHappened escalation={e} />

      <Section title="The chat" icon="chat">
        {hidden ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#F4F3FA', borderRadius: 18, padding: 14 }}>
            <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="lock" size={17} color={colors['violet-deep']} />
            </View>
            <Text variant="label" color={colors['ink-soft']} style={{ flex: 1 }}>
              The rest of the chat is hidden: this patient hasn’t allowed AI use of their records. You can still message them.
            </Text>
          </View>
        ) : transcript.length ? (
          <View style={{ gap: 10 }}>
            {transcript.map((line, i) => (
              <Animated.View key={i} entering={FadeIn.delay(Math.min(i, 8) * 40).duration(220)}>
                <Line line={line} name={e.patient.full_name} />
              </Animated.View>
            ))}
          </View>
        ) : (
          <Text variant="caption" color={colors.subtle}>
            No other messages in this chat.
          </Text>
        )}
      </Section>
    </ClinicScreen>
  );
}

/** What kind of alert this is, the assistant's read of it, and the patient's own words. */
function WhatHappened({ escalation: e }: { escalation: Escalation }) {
  const k = ESCALATION_KIND[e.kind];
  const emergency = e.kind === 'emergency';
  const head = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View
        style={{
          width: 46,
          height: 46,
          borderRadius: 16,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: emergency ? 'rgba(255,255,255,0.2)' : '#FFFFFF',
        }}
      >
        <Icon name={k.icon} size={22} color={emergency ? '#FFFFFF' : k.ink} strokeWidth={2.2} />
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="subheading" color={emergency ? '#FFFFFF' : k.ink} accessibilityRole="header">
          {k.long}
        </Text>
        <Text variant="caption" color={emergency ? 'rgba(255,255,255,0.85)' : colors.muted}>
          {clock12h(e.when_label)}
        </Text>
      </View>
    </View>
  );
  const detail = e.detail ? (
    <Text variant="heading" color={emergency ? '#FFFFFF' : colors.ink}>
      {e.detail}
    </Text>
  ) : null;
  const words = (
    <View
      style={{
        backgroundColor: emergency ? 'rgba(255,255,255,0.96)' : '#FFFFFF',
        borderRadius: 20,
        borderTopLeftRadius: 6,
        padding: 14,
        gap: 6,
      }}
    >
      <Text variant="caption" color={colors.subtle}>
        In their words
      </Text>
      <Text variant="bodyMedium" style={{ fontSize: 16, lineHeight: 23 }}>
        “{e.excerpt}”
      </Text>
    </View>
  );

  if (emergency) {
    return (
      <Animated.View entering={FadeInDown.duration(260)} style={[{ borderRadius: 26 }, shadows.raised]}>
        <LinearGradient colors={[...gradients.emergency]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 26, padding: 16, gap: 14 }}>
          {head}
          {detail}
          {words}
        </LinearGradient>
      </Animated.View>
    );
  }
  return (
    <Animated.View entering={FadeInDown.duration(260)} style={[{ backgroundColor: k.tint, borderRadius: 26, padding: 16, gap: 14 }, shadows.soft]}>
      {head}
      {detail}
      {words}
    </Animated.View>
  );
}

/** One line of the patient's chat with the assistant. The assistant's side wears violet. */
function Line({ line, name }: { line: ChatLine; name: string }) {
  if (line.role === 'user') {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, maxWidth: '88%' }}>
        <Avatar name={name} size={28} ring={false} />
        <View style={{ flexShrink: 1, gap: 3 }}>
          <View style={{ backgroundColor: '#EEF3FB', borderRadius: 18, borderBottomLeftRadius: 6, paddingHorizontal: 13, paddingVertical: 9 }}>
            <Text variant="body">{line.text}</Text>
          </View>
          <Text variant="caption" color={colors.subtle} style={{ fontSize: 11 }}>
            {clock12h(line.when_label)}
          </Text>
        </View>
      </View>
    );
  }
  const alert = line.kind === 'emergency';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, alignSelf: 'flex-end', maxWidth: '88%' }}>
      <View style={{ flexShrink: 1, gap: 3, alignItems: 'flex-end' }}>
        <View
          style={{
            backgroundColor: alert ? colors['urgent-soft'] : colors['violet-soft'],
            borderRadius: 18,
            borderBottomRightRadius: 6,
            paddingHorizontal: 13,
            paddingVertical: 9,
          }}
        >
          <Text variant="body" color={alert ? colors.urgent : colors.ink} style={alert ? { fontFamily: fonts.semibold } : undefined}>
            {line.text}
          </Text>
        </View>
        <Text variant="caption" color={colors.subtle} style={{ fontSize: 11 }}>
          Assistant, {clock12h(line.when_label)}
        </Text>
      </View>
      <CopilotMark size={26} />
    </View>
  );
}
