import { ActivityIndicator, View } from 'react-native';

import { MeshBackground } from '@/components/ui/mesh-background';
import { colors } from '@/theme/tokens';

export function LoadingScreen() {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel="Loading">
      <MeshBackground />
      <ActivityIndicator color={colors.violet} />
    </View>
  );
}
