import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PILL_TAB_BAR_SPACE } from '@/components/navigation/pill-tab-bar';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { MeshBackground } from '@/components/ui/mesh-background';
import { Text } from '@/components/ui/text';
import { useAuth } from '@/features/auth/use-auth';
import { colors } from '@/theme/tokens';

/** Account basics. Profile editing, language and consent changes arrive with later phases. */
export function SettingsScreen({ withPillBar }: { withPillBar?: boolean }) {
  const insets = useSafeAreaInsets();
  const { user, signOut } = useAuth();
  return (
    <View style={{ flex: 1 }}>
      <MeshBackground />
      <View style={{ flex: 1, paddingTop: insets.top + 20, paddingHorizontal: 20, gap: 18, paddingBottom: withPillBar ? PILL_TAB_BAR_SPACE : 20 }}>
        <Text variant="title" accessibilityRole="header">Settings</Text>
        <Card radius={24} style={{ gap: 4 }}>
          <Text variant="caption">Signed in as</Text>
          <Text variant="subheading">{user?.email ?? 'Not signed in'}</Text>
          <Text variant="caption" color={colors.muted}>{user?.role === 'doctor' ? 'Doctor account' : user?.role === 'patient' ? 'Patient account' : user?.role === 'admin' ? 'Admin account' : ''}</Text>
        </Card>
        <Button title="Sign out" variant="secondary" onPress={signOut} fullWidth />
      </View>
    </View>
  );
}
