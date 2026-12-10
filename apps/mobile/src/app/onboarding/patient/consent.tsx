import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Icon } from '@/components/icons/icon';
import { FormScreen } from '@/components/layout/form-screen';
import { LoadingScreen } from '@/components/layout/loading-screen';
import { Text } from '@/components/ui/text';
import { ToggleCard } from '@/components/ui/toggle-card';
import { useSession } from '@/features/auth/session-store';
import { usePatientOnboarding, usePatientStep, type PatientOnboarding } from '@/features/onboarding/patient-steps';
import { api, errorMessage } from '@/lib/api/client';
import { colors } from '@/theme/tokens';

function Badge({ name, bg, ink }: { name: 'sparkle' | 'document' | 'check'; bg: string; ink: string }) {
  return (
    <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: bg, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={name} size={18} color={ink} strokeWidth={2} />
    </View>
  );
}

export default function Consent() {
  const { data } = usePatientOnboarding();
  if (!data) return <LoadingScreen />;
  return <ConsentForm data={data} />;
}

function ConsentForm({ data }: { data: PatientOnboarding }) {
  const { run, busy, error, setError, progress } = usePatientStep('consent');
  const [ai, setAi] = useState(data.consent?.ai_records ?? true);
  const [privacy, setPrivacy] = useState(data.consent?.privacy ?? false);
  const [terms, setTerms] = useState(data.consent?.terms ?? false);

  const finish = () =>
    run(
      () => api.PUT('/patient/onboarding/consent', { body: { ai_records: ai, privacy, terms } }),
      async () => {
        const { error: completeError } = await api.POST('/patient/onboarding/complete');
        if (completeError) {
          setError(errorMessage(completeError));
          return;
        }
        const { data: me } = await api.GET('/me');
        if (me) useSession.getState().setUser(me);
        router.replace('/onboarding/patient/done');
      },
    );

  return (
    <FormScreen
      title="Your privacy"
      subtitle="You're in control of how your information is used. You can change these in settings."
      step={progress}
      primary={{ title: 'Finish', onPress: finish, loading: busy, disabled: !(privacy && terms) }}
      error={error}
    >
      <ToggleCard
        title="Personalised answers"
        description="Let the care assistant read your allergies, medicines and records so its answers are about you. Recommended."
        icon={<Badge name="sparkle" bg={colors['violet-soft']} ink={colors.violet} />}
        value={ai}
        onChange={setAi}
      />
      <ToggleCard
        title="Privacy notice"
        description="I've read how my health information is stored, who can see it and how to delete it."
        icon={<Badge name="document" bg={colors['blue-soft']} ink={colors['blue-deep']} />}
        value={privacy}
        onChange={setPrivacy}
        required
      />
      <ToggleCard
        title="Terms of use"
        description="I agree to the terms. The assistant gives information, not a diagnosis; in an emergency I'll call for help."
        icon={<Badge name="check" bg={colors['mint-soft']} ink={colors['mint-deep']} />}
        value={terms}
        onChange={setTerms}
        required
      />
      <Text variant="caption" align="center">
        * Needed to use the app
      </Text>
    </FormScreen>
  );
}
