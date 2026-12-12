import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';

import { MeshBackground } from '@/components/ui/mesh-background';
import { i18n } from '@/lib/i18n';
import { colors } from '@/theme/tokens';

export function LoadingScreen() {
  const { t } = useTranslation('auth', { i18n });
  return (
    <View
      style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}
      accessible
      accessibilityRole="progressbar"
      accessibilityState={{ busy: true }}
      accessibilityLabel={t('ui.loading')}
    >
      <MeshBackground />
      <ActivityIndicator color={colors.violet} />
    </View>
  );
}
