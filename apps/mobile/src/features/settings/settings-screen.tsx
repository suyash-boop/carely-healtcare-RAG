import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icons/icon';
import { PILL_TAB_BAR_SPACE } from '@/components/navigation/pill-tab-bar';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { MeshBackground } from '@/components/ui/mesh-background';
import { Text } from '@/components/ui/text';
import { ToggleCard } from '@/components/ui/toggle-card';
import { chatKeys } from '@/features/assistant/api';
import { useAuth } from '@/features/auth/use-auth';
import { PATIENT_ONBOARDING_KEY, usePatientOnboarding } from '@/features/onboarding/patient-steps';
import { ErrorNote } from '@/features/visits/components';
import { api, errorMessage } from '@/lib/api/client';
import { APP_LANGUAGES, i18n, type AppLanguage } from '@/lib/i18n';
import { useLanguage } from '@/lib/i18n/language';
import { colors } from '@/theme/tokens';

/** Account basics, and for patients the app's language and what the AI may read. */
export function SettingsScreen({ withPillBar }: { withPillBar?: boolean }) {
  const { t } = useTranslation('settings');
  const insets = useSafeAreaInsets();
  const { user, signOut } = useAuth();
  const choose = useLanguage((s) => s.choose);
  const account =
    user?.role === 'doctor' ? t('doctorAccount') : user?.role === 'patient' ? t('patientAccount') : user?.role === 'admin' ? t('adminAccount') : '';
  return (
    <View style={{ flex: 1 }}>
      <MeshBackground />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: insets.top + 20, paddingHorizontal: 20, gap: 18, paddingBottom: withPillBar ? PILL_TAB_BAR_SPACE : 20 }}
      >
        <Text variant="title" accessibilityRole="header">
          {t('title')}
        </Text>
        <Card radius={24} style={{ gap: 4 }}>
          <Text variant="caption">{t('signedInAs')}</Text>
          <Text variant="subheading">{user?.email ?? t('notSignedIn')}</Text>
          <Text variant="caption" color={colors.muted}>
            {account}
          </Text>
        </Card>
        {user?.role === 'patient' ? (
          <Card radius={24} style={{ gap: 10 }}>
            <ChoiceChips<AppLanguage>
              label={t('appLanguage')}
              choices={APP_LANGUAGES.map((l) => ({ value: l.code, label: l.label }))}
              value={i18n.language as AppLanguage}
              onChange={choose}
            />
            <Text variant="caption">{t('appLanguageHint')}</Text>
          </Card>
        ) : null}
        {user?.role === 'patient' ? <PersonalisedAnswers /> : null}
        <Button title={t('signOut')} variant="secondary" onPress={signOut} fullWidth />
      </ScrollView>
    </View>
  );
}

/** Whether the care assistant and the doctors' copilot may read the patient's records. */
function PersonalisedAnswers() {
  const { t } = useTranslation('settings');
  const qc = useQueryClient();
  const onboarding = usePatientOnboarding();
  // Shown straight away when switched; put back if saving fails.
  const [pending, setPending] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const current = onboarding.data?.consent?.ai_records ?? false;
  const value = pending ?? current;

  const change = async (next: boolean) => {
    setPending(next);
    setError(null);
    setSaved(false);
    const { data, error: apiError } = await api.PUT('/patient/onboarding/consent', {
      body: { ai_records: next, privacy: true, terms: true },
    });
    if (data) {
      qc.setQueryData(PATIENT_ONBOARDING_KEY, data);
      void qc.invalidateQueries({ queryKey: chatKeys.status });
      setSaved(true);
    } else {
      setError(errorMessage(apiError));
    }
    setPending(null);
  };

  return (
    <View style={{ gap: 8 }}>
      <Text variant="label" color={colors.subtle} style={{ marginLeft: 4 }}>
        {t('privacy')}
      </Text>
      {onboarding.isPending ? (
        <ActivityIndicator color={colors.violet} />
      ) : (
        <ToggleCard
          title={t('personalisedTitle')}
          description={t('personalisedBody')}
          icon={
            <View
              style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: colors['violet-soft'], alignItems: 'center', justifyContent: 'center' }}
            >
              <Icon name="sparkle" size={18} color={colors.violet} strokeWidth={2} />
            </View>
          }
          value={value}
          onChange={(v) => {
            if (pending == null) void change(v);
          }}
        />
      )}
      {saved ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: 4 }} accessibilityLiveRegion="polite">
          <Icon name="check" size={14} color={colors['mint-deep']} strokeWidth={2.6} />
          <Text variant="caption" color={colors['mint-deep']}>
            {t('saved')}
          </Text>
        </View>
      ) : null}
      <ErrorNote message={error ?? (onboarding.isError ? onboarding.error.message : null)} />
    </View>
  );
}
