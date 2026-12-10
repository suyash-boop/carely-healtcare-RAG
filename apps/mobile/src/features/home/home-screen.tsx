import { router } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icons/icon';
import { HeartMetricIcon, SleepMetricIcon, SugarMetricIcon } from '@/components/icons/metric-icons';
import { Gauge } from '@/components/health/gauge';
import { MetricTile } from '@/components/health/metric-tile';
import { CareMascot } from '@/components/mascot/care-mascot';
import { PILL_TAB_BAR_SPACE } from '@/components/navigation/pill-tab-bar';
import { Avatar } from '@/components/ui/avatar';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { IconButton } from '@/components/ui/icon-button';
import { MeshBackground } from '@/components/ui/mesh-background';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Text } from '@/components/ui/text';

import type { HomeData } from './sample-data';

export function HomeScreen({ data }: { data: HomeData }) {
  const insets = useSafeAreaInsets();

  return (
    <View style={{ flex: 1 }}>
      <MeshBackground />
      <ScrollView
        contentContainerStyle={{
          paddingTop: insets.top + 14,
          paddingBottom: insets.bottom + PILL_TAB_BAR_SPACE,
          paddingHorizontal: 18,
          gap: 14,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <IconButton icon="menu" label="Menu" />
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <IconButton icon="bell" label="Notifications, 1 new" badge />
            <Avatar name={data.fullName} size={48} />
          </View>
        </View>

        <View style={{ alignItems: 'center', gap: 14, marginTop: 12 }}>
          <Chip
            tone="glass"
            size="md"
            label="Care assistant"
            icon={<Icon name="sparkle" size={15} color="#0E1320" />}
            style={{ alignSelf: 'center' }}
          />
          <Text variant="display" align="center" style={{ maxWidth: 340 }} accessibilityRole="header">
            Hi {data.firstName}, how are you feeling?
          </Text>
        </View>

        <PressableScale
          onPress={() => router.push('/patient/assistant')}
          accessibilityRole="button"
          accessibilityLabel="Talk to your care assistant"
          style={{ alignSelf: 'center', marginVertical: 2 }}
        >
          <CareMascot size={150} />
        </PressableScale>

        <Card radius={32} padding={16} style={{ paddingTop: 20 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingLeft: 4 }}>
            <Text variant="heading" accessibilityRole="header">
              Health overview
            </Text>
            <IconButton icon="arrowUpRight" label="Open health details" variant="dark" size={48} iconSize={18} />
          </View>

          <View style={{ marginTop: 2 }}>
            <Gauge value={data.dosesTaken} max={data.dosesPlanned} label="Medicine doses taken" />
          </View>

          <View style={{ flexDirection: 'row', gap: 9, marginTop: 14 }}>
            <MetricTile icon={<HeartMetricIcon />} label="Heart" parts={[{ value: String(data.heartRate), unit: 'bpm' }]} />
            <MetricTile
              icon={<SleepMetricIcon />}
              label="Sleep"
              parts={[
                { value: String(data.sleep.hours), unit: 'h' },
                { value: String(data.sleep.minutes), unit: 'm' },
              ]}
            />
            <MetricTile icon={<SugarMetricIcon />} label="Sugar" parts={[{ value: String(data.fastingSugar), unit: 'mg/dL' }]} />
          </View>
        </Card>
      </ScrollView>
    </View>
  );
}
