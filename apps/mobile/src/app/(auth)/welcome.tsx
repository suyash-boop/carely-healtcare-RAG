import { Link } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SystemStatusCard } from '@/features/system/system-status-card';

// Phase 0 developer screen: proves routing, styling and the API connection.
// Phase 2 replaces it with the real welcome and sign-in screens.
export default function Welcome() {
  return (
    <SafeAreaView className="flex-1 bg-canvas">
      <ScrollView contentContainerClassName="gap-6 px-5 pb-10 pt-6">
        <View className="gap-2">
          <Text className="font-semibold text-[32px] leading-[36px] tracking-tight text-ink">
            Healthcare Assistant
          </Text>
          <Text className="font-sans text-[15px] text-muted">
            Development build. This screen checks that the app can reach the API.
          </Text>
        </View>

        <SystemStatusCard />

        <View className="gap-3">
          <Link href="/patient/home" asChild>
            <Pressable className="h-14 items-center justify-center rounded-full bg-ink active:opacity-80">
              <Text className="font-semibold text-[16px] text-white">Open patient side</Text>
            </Pressable>
          </Link>
          <Link href="/doctor/queue" asChild>
            <Pressable className="h-14 items-center justify-center rounded-full border border-line bg-surface active:opacity-80">
              <Text className="font-semibold text-[16px] text-ink">Open doctor side</Text>
            </Pressable>
          </Link>
          <Link href="/design" asChild>
            <Pressable className="h-14 items-center justify-center rounded-full border border-line bg-surface active:opacity-80">
              <Text className="font-semibold text-[16px] text-ink">Open design system</Text>
            </Pressable>
          </Link>
          <View className="flex-row justify-center gap-6 pt-1">
            <Link href="/onboarding/patient" className="font-medium text-[14px] text-blue-deep">
              Patient onboarding
            </Link>
            <Link href="/onboarding/doctor" className="font-medium text-[14px] text-blue-deep">
              Doctor onboarding
            </Link>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
