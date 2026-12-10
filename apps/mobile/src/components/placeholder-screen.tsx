import { Link } from 'expo-router';
import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

type Props = { title: string; phase: string; description: string };

/** Stand-in for screens that later phases build. */
export function PlaceholderScreen({ title, phase, description }: Props) {
  return (
    <SafeAreaView className="flex-1 bg-canvas">
      <View className="flex-1 justify-center gap-3 px-6">
        <Text className="font-medium text-[13px] text-violet-deep">{phase}</Text>
        <Text className="font-semibold text-[28px] leading-[32px] tracking-tight text-ink">
          {title}
        </Text>
        <Text className="font-sans text-[15px] leading-[22px] text-muted">{description}</Text>
        <Link href="/welcome" className="mt-4 font-medium text-[15px] text-blue-deep">
          Back to the start
        </Link>
      </View>
    </SafeAreaView>
  );
}
