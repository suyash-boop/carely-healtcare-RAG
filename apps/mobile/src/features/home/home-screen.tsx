import { router } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icons/icon';
import { HeartMetricIcon, SleepMetricIcon, SugarMetricIcon } from '@/components/icons/metric-icons';
import { Gauge } from '@/components/health/gauge';
import { MetricTile } from '@/components/health/metric-tile';
import { CareMascot } from '@/components/mascot/care-mascot';
import { PILL_TAB_BAR_SPACE } from '@/components/navigation/pill-tab-bar';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { IconButton } from '@/components/ui/icon-button';
import { MeshBackground } from '@/components/ui/mesh-background';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Text } from '@/components/ui/text';
import type { PatientHome } from '@/features/visits/api';
import { SectionTitle, VisitTicket } from '@/features/visits/components';
import { hoursAndMinutes } from '@/features/visits/format';
import { colors } from '@/theme/tokens';

import { MedicinesSheet } from './medicines-sheet';
import { ReadingSheet, type LoggableKind } from './reading-sheet';

const NONE = '–';

type Props = { home: PatientHome; refreshing?: boolean; onRefresh?: () => void };

export function HomeScreen({ home, refreshing = false, onRefresh }: Props) {
  const insets = useSafeAreaInsets();
  const [logging, setLogging] = useState<LoggableKind | null>(null);
  const [medicinesOpen, setMedicinesOpen] = useState(false);

  const firstName = home.first_name ?? 'there';
  const fullName = [home.first_name, home.last_name].filter(Boolean).join(' ') || 'You';
  const { heart_rate: heart, sleep, blood_sugar: sugar } = home.latest;
  const sleepParts = sleep ? hoursAndMinutes(sleep.value) : null;
  const { taken, planned, days } = home.doses;
  const window = days <= 1 ? 'today' : `last ${days} days`;

  return (
    <View style={{ flex: 1 }}>
      <MeshBackground />
      <ScrollView
        refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} /> : undefined}
        contentContainerStyle={{
          paddingTop: insets.top + 14,
          paddingBottom: insets.bottom + PILL_TAB_BAR_SPACE,
          paddingHorizontal: 18,
          gap: 14,
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <IconButton icon="menu" label="Settings" onPress={() => router.push('/patient/settings')} />
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <IconButton icon="bell" label="Notifications" />
            <Avatar name={fullName} size={48} />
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
            Hi {firstName}, how are you feeling?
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
            <IconButton
              icon="pill"
              label="Today's medicines"
              variant="dark"
              size={48}
              iconSize={19}
              onPress={() => setMedicinesOpen(true)}
            />
          </View>

          {planned > 0 ? (
            <PressableScale
              onPress={() => setMedicinesOpen(true)}
              accessibilityRole="button"
              accessibilityLabel={`Medicine doses taken, ${window}: ${taken} of ${planned}. Open today's medicines`}
              style={{ marginTop: 2 }}
            >
              <Gauge value={taken} max={planned} label={`Doses taken, ${window}`} />
            </PressableScale>
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4, paddingVertical: 14 }}>
              <Icon name="pill" size={20} color={colors.muted} />
              <Text variant="body" color={colors.muted} style={{ flex: 1 }}>
                No daily medicines to track. Tap a tile below to log a reading.
              </Text>
            </View>
          )}

          <View style={{ flexDirection: 'row', gap: 9, marginTop: 14 }}>
            <MetricTile
              icon={<HeartMetricIcon />}
              label="Heart"
              parts={[heart ? { value: String(Math.round(heart.value)), unit: 'bpm' } : { value: NONE }]}
              onPress={() => setLogging('heart_rate')}
            />
            <MetricTile
              icon={<SleepMetricIcon />}
              label="Sleep"
              parts={
                sleepParts
                  ? [
                      { value: String(sleepParts.hours), unit: 'h' },
                      { value: String(sleepParts.minutes), unit: 'm' },
                    ]
                  : [{ value: NONE }]
              }
              onPress={() => setLogging('sleep')}
            />
            <MetricTile
              icon={<SugarMetricIcon />}
              label="Sugar"
              parts={[sugar ? { value: String(Math.round(sugar.value)), unit: 'mg/dL' } : { value: NONE }]}
              onPress={() => setLogging('blood_sugar')}
            />
          </View>
        </Card>

        <View style={{ gap: 10, marginTop: 6 }}>
          <SectionTitle
            right={
              <PressableScale
                onPress={() => router.push('/patient/visits')}
                accessibilityRole="link"
                style={{ minHeight: 32, justifyContent: 'center' }}
              >
                <Text variant="label" color={colors['blue-deep']}>
                  All visits
                </Text>
              </PressableScale>
            }
          >
            Next visit
          </SectionTitle>
          {home.next_visit ? (
            <VisitTicket
              appointment={home.next_visit}
              onPress={() => router.push({ pathname: '/visits/[id]', params: { id: home.next_visit!.id } })}
            />
          ) : (
            <Card radius={26} padding={18} style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <View
                style={{
                  width: 48,
                  height: 48,
                  borderRadius: 24,
                  backgroundColor: colors['blue-soft'],
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Icon name="calendar" size={22} color={colors['blue-deep']} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="bodyMedium">No visit booked</Text>
                <Text variant="caption">See a doctor in person or by video.</Text>
              </View>
              <Button title="Book" size="md" onPress={() => router.push('/visits/book')} />
            </Card>
          )}
        </View>
      </ScrollView>

      <ReadingSheet kind={logging} onClose={() => setLogging(null)} />
      <MedicinesSheet visible={medicinesOpen} onClose={() => setMedicinesOpen(false)} />
    </View>
  );
}
