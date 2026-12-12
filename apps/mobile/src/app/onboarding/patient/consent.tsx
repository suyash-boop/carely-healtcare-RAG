import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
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
  const { t } = useTranslation('onboarding');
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
      testID="onboarding-consent"
      title={t('consent.title')}
      subtitle={t('consent.subtitle')}
      step={progress}
      primary={{ title: t('consent.finish'), onPress: finish, loading: busy, disabled: !(privacy && terms) }}
      error={error}
    >
      <ToggleCard
        title={t('consent.aiTitle')}
        description={t('consent.aiBody')}
        icon={<Badge name="sparkle" bg={colors['violet-soft']} ink={colors.violet} />}
        value={ai}
        onChange={setAi}
        testID="consent-ai"
      />
      <ToggleCard
        title={t('consent.privacyTitle')}
        description={t('consent.privacyBody')}
        icon={<Badge name="document" bg={colors['blue-soft']} ink={colors['blue-deep']} />}
        value={privacy}
        onChange={setPrivacy}
        testID="consent-privacy"
        required
      />
      <ToggleCard
        title={t('consent.termsTitle')}
        description={t('consent.termsBody')}
        icon={<Badge name="check" bg={colors['mint-soft']} ink={colors['mint-deep']} />}
        value={terms}
        onChange={setTerms}
        testID="consent-terms"
        required
      />
      <Text variant="caption" align="center">
        {t('consent.required')}
      </Text>
    </FormScreen>
  );
}
