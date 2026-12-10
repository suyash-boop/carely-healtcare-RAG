import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Text } from '@/components/ui/text';
import { colors } from '@/theme/tokens';

type Props = { title: string; phase: string; description: string };

/** Stand-in for screens that later phases build. */
export function PlaceholderScreen({ title, phase, description }: Props) {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.canvas }}>
      <View style={{ flex: 1, justifyContent: 'center', gap: 10, paddingHorizontal: 24 }}>
        <Text variant="label" color={colors['violet-deep']}>
          Coming in {phase}
        </Text>
        <Text variant="title">{title}</Text>
        <Text variant="body" color={colors.muted}>
          {description}
        </Text>
      </View>
    </SafeAreaView>
  );
}
