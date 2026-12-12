import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GoogleLogo } from '@/components/icons/google-logo';
import { Icon } from '@/components/icons/icon';
import { CareMascot } from '@/components/mascot/care-mascot';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { MeshBackground } from '@/components/ui/mesh-background';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Text } from '@/components/ui/text';
import { getGoogleIdToken, googleSignInAvailable } from '@/features/auth/google';
import { useAuth } from '@/features/auth/use-auth';
import { api, errorMessage } from '@/lib/api/client';
import { colors } from '@/theme/tokens';

export default function Welcome() {
  const { t } = useTranslation('auth');
  const insets = useSafeAreaInsets();
  const { startSession } = useAuth();
  const [googleBusy, setGoogleBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const continueWithGoogle = async () => {
    setError(null);
    setGoogleBusy(true);
    try {
      const idToken = await getGoogleIdToken();
      const { data, error: apiError } = await api.POST('/auth/google', { body: { id_token: idToken } });
      if (data) await startSession(data);
      else setError(errorMessage(apiError));
    } catch (e) {
      setError(e instanceof Error ? e.message : t('welcome.googleFailed'));
    } finally {
      setGoogleBusy(false);
    }
  };

  return (
    <View style={{ flex: 1 }} testID="screen-welcome">
      <MeshBackground />
      <View style={{ flex: 1, paddingTop: insets.top + 24, paddingHorizontal: 24, justifyContent: 'center', alignItems: 'center', gap: 18 }}>
        <CareMascot size={200} />
        <Chip
          tone="glass"
          size="md"
          label={t('welcome.badge')}
          icon={<Icon name="sparkle" size={15} color={colors.ink} />}
          style={{ alignSelf: 'center' }}
        />
        <Text variant="display" align="center" style={{ maxWidth: 330 }} accessibilityRole="header">
          {t('welcome.title')}
        </Text>
        <Text variant="body" align="center" color={colors.muted} style={{ maxWidth: 310 }}>
          {t('welcome.body')}
        </Text>
      </View>

      <View style={{ paddingHorizontal: 20, paddingBottom: Math.max(insets.bottom, 16) + 8, gap: 12 }}>
        {error ? (
          <View style={{ backgroundColor: colors['urgent-soft'], borderRadius: 14, padding: 12 }} accessibilityLiveRegion="polite">
            <Text variant="label" color={colors.urgent}>{error}</Text>
          </View>
        ) : null}
        {googleSignInAvailable ? (
          <Button
            title={t('welcome.google')}
            variant="secondary"
            icon={<GoogleLogo size={20} />}
            loading={googleBusy}
            onPress={continueWithGoogle}
            testID="welcome-google"
            fullWidth
          />
        ) : null}
        <Button
          title={t('welcome.email')}
          icon={<Icon name="document" size={18} color="#FFFFFF" />}
          onPress={() => router.push('/sign-in/email')}
          testID="welcome-email"
          fullWidth
        />
        <Text variant="caption" align="center" style={{ marginTop: 4 }}>
          {t('welcome.terms')}
        </Text>
        {__DEV__ ? (
          <PressableScale
            onPress={() => router.push('/dev')}
            accessibilityRole="button"
            hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
            style={{ alignSelf: 'center', padding: 6 }}
          >
            <Text variant="caption" color={colors['blue-deep']}>{t('welcome.devTools')}</Text>
          </PressableScale>
        ) : null}
      </View>
    </View>
  );
}
