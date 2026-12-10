import { router } from 'expo-router';
import { useState } from 'react';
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
import { getGoogleIdToken } from '@/features/auth/google';
import { useAuth } from '@/features/auth/use-auth';
import { api, errorMessage } from '@/lib/api/client';
import { colors } from '@/theme/tokens';

export default function Welcome() {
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
      setError(e instanceof Error ? e.message : 'Google sign-in failed. Try again.');
    } finally {
      setGoogleBusy(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <MeshBackground />
      <View style={{ flex: 1, paddingTop: insets.top + 24, paddingHorizontal: 24, justifyContent: 'center', alignItems: 'center', gap: 18 }}>
        <CareMascot size={200} />
        <Chip
          tone="glass"
          size="md"
          label="Care assistant"
          icon={<Icon name="sparkle" size={15} color={colors.ink} />}
          style={{ alignSelf: 'center' }}
        />
        <Text variant="display" align="center" style={{ maxWidth: 330 }} accessibilityRole="header">
          Your care, all in one place
        </Text>
        <Text variant="body" align="center" color={colors.muted} style={{ maxWidth: 310 }}>
          Book visits, keep your health records together and get answers you can trust.
        </Text>
      </View>

      <View style={{ paddingHorizontal: 20, paddingBottom: Math.max(insets.bottom, 16) + 8, gap: 12 }}>
        {error ? (
          <View style={{ backgroundColor: colors['urgent-soft'], borderRadius: 14, padding: 12 }} accessibilityLiveRegion="polite">
            <Text variant="label" color={colors.urgent}>{error}</Text>
          </View>
        ) : null}
        <Button
          title="Continue with Google"
          variant="secondary"
          icon={<GoogleLogo size={20} />}
          loading={googleBusy}
          onPress={continueWithGoogle}
          fullWidth
        />
        <Button
          title="Continue with email"
          icon={<Icon name="document" size={18} color="#FFFFFF" />}
          onPress={() => router.push('/sign-in/email')}
          fullWidth
        />
        <Text variant="caption" align="center" style={{ marginTop: 4 }}>
          By continuing, you agree to the terms of use and privacy notice.
        </Text>
        {__DEV__ ? (
          <PressableScale onPress={() => router.push('/dev')} accessibilityRole="button" style={{ alignSelf: 'center', padding: 6 }}>
            <Text variant="caption" color={colors['blue-deep']}>Developer tools</Text>
          </PressableScale>
        ) : null}
      </View>
    </View>
  );
}
