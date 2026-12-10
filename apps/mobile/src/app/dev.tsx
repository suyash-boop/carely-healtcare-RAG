import { Link } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';
import { SystemStatusCard } from '@/features/system/system-status-card';
import { colors } from '@/theme/tokens';

/** Developer screen: API connection and shortcuts. Linked from the welcome screen in dev builds only. */
export default function DevScreen() {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.canvas }}>
      <ScrollView contentContainerStyle={{ gap: 20, padding: 20 }}>
        <Text variant="title">Developer</Text>
        <SystemStatusCard />
        <View style={{ gap: 10 }}>
          <Link href="/design" asChild>
            <Button title="Design system" variant="secondary" />
          </Link>
          <Link href="/patient/home" asChild>
            <Button title="Patient home preview" variant="secondary" />
          </Link>
          <Link href="/welcome" asChild>
            <Button title="Back to welcome" variant="secondary" />
          </Link>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
