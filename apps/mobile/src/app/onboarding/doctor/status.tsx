import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icons/icon';
import { CareMascot } from '@/components/mascot/care-mascot';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { MeshBackground } from '@/components/ui/mesh-background';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Text } from '@/components/ui/text';
import { useSession } from '@/features/auth/session-store';
import { useAuth } from '@/features/auth/use-auth';
import { useDoctorOnboarding } from '@/features/onboarding/doctor-steps';
import { colors } from '@/theme/tokens';

type StepState = 'done' | 'current' | 'upcoming' | 'failed';

function TimelineStep({ title, detail, state, last }: { title: string; detail: string; state: StepState; last?: boolean }) {
  const dot = {
    done: { bg: colors.mint, icon: 'check' as const },
    current: { bg: colors.violet, icon: null },
    upcoming: { bg: '#D5DAE3', icon: null },
    failed: { bg: colors.emergency, icon: 'close' as const },
  }[state];
  return (
    <View style={{ flexDirection: 'row', gap: 14 }}>
      <View style={{ alignItems: 'center' }}>
        <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: dot.bg, alignItems: 'center', justifyContent: 'center' }}>
          {dot.icon ? <Icon name={dot.icon} size={15} color="#FFFFFF" strokeWidth={2.8} /> : <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: '#FFFFFF' }} />}
        </View>
        {!last ? <View style={{ width: 2, flex: 1, minHeight: 22, backgroundColor: '#E3E6EC', marginVertical: 4 }} /> : null}
      </View>
      <View style={{ flex: 1, paddingBottom: last ? 0 : 16, gap: 2 }}>
        <Text variant="subheading" color={state === 'upcoming' ? colors.subtle : colors.ink}>{title}</Text>
        <Text variant="caption">{detail}</Text>
      </View>
    </View>
  );
}

export default function DoctorStatus() {
  const insets = useSafeAreaInsets();
  const email = useSession((s) => s.user?.email);
  const { data, refetch, isRefetching } = useDoctorOnboarding();
  const { reloadAndRoute, signOut } = useAuth();
  const [checked, setChecked] = useState(false);

  const status = data?.verification_status ?? 'pending';
  const approved = status === 'approved';
  const rejected = status === 'rejected';

  const check = async () => {
    const { data: fresh } = await refetch();
    setChecked(true);
    if (fresh?.verification_status === 'approved') await reloadAndRoute();
  };

  return (
    <View style={{ flex: 1 }}>
      <MeshBackground />
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 24, paddingHorizontal: 20, paddingBottom: 24, gap: 18, alignItems: 'stretch' }}>
        <View style={{ alignItems: 'center', gap: 12 }}>
          <CareMascot size={150} />
          <Text variant="title" align="center" accessibilityRole="header">
            {approved ? "You're verified" : rejected ? "We couldn't verify you yet" : "We're checking your registration"}
          </Text>
          <Text variant="body" align="center" color={colors.muted} style={{ maxWidth: 330 }}>
            {approved
              ? 'Your patient queue and copilot are ready.'
              : rejected
                ? 'Please update your details and send them again.'
                : `For patients' safety, a member of our team checks every doctor before they can see patient information. We'll email ${email ?? 'you'} when it's done.`}
          </Text>
        </View>

        {rejected && data?.rejection_reason ? (
          <Card radius={20} style={{ backgroundColor: colors['urgent-soft'] }}>
            <Text variant="label" color={colors.urgent}>Reason</Text>
            <Text variant="body" color={colors.ink}>{data.rejection_reason}</Text>
          </Card>
        ) : null}

        <Card radius={24}>
          <TimelineStep title="Details sent" detail="Specialty, registration and hours" state="done" />
          <TimelineStep
            title="Review by our team"
            detail={rejected ? 'Something needs fixing' : approved ? 'Checked' : 'In progress'}
            state={rejected ? 'failed' : approved ? 'done' : 'current'}
          />
          <TimelineStep title="Ready to see patients" detail="Queue, schedule and copilot" state={approved ? 'done' : 'upcoming'} last />
        </Card>
      </ScrollView>

      <View style={{ paddingHorizontal: 20, paddingBottom: Math.max(insets.bottom, 16) + 6, gap: 10 }}>
        {approved ? (
          <Button title="Open my queue" onPress={reloadAndRoute} fullWidth />
        ) : rejected ? (
          <Button title="Update my details" onPress={() => router.replace('/onboarding/doctor/about')} fullWidth />
        ) : (
          <Button title={checked && !isRefetching ? 'Still in review. Check again' : 'Check status'} variant="secondary" onPress={check} loading={isRefetching} fullWidth />
        )}
        <PressableScale onPress={signOut} accessibilityRole="button" style={{ height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <Text variant="bodyMedium" color={colors.muted}>Sign out</Text>
        </PressableScale>
      </View>
    </View>
  );
}
