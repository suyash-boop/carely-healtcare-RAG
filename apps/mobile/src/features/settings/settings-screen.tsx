import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PILL_TAB_BAR_SPACE } from '@/components/navigation/pill-tab-bar';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { MeshBackground } from '@/components/ui/mesh-background';
import { Text } from '@/components/ui/text';
import { useAuth } from '@/features/auth/use-auth';
import { APP_LANGUAGES, i18n, type AppLanguage } from '@/lib/i18n';
import { useLanguage } from '@/lib/i18n/language';
import { colors } from '@/theme/tokens';

/** Account basics, and for patients the app's language. */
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
      <View style={{ flex: 1, paddingTop: insets.top + 20, paddingHorizontal: 20, gap: 18, paddingBottom: withPillBar ? PILL_TAB_BAR_SPACE : 20 }}>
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
        <Button title={t('signOut')} variant="secondary" onPress={signOut} fullWidth />
      </View>
    </View>
  );
}
