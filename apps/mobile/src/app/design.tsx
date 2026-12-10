import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/icons/icon';
import {
  HeartMetricIcon,
  PressureMetricIcon,
  SleepMetricIcon,
  SugarMetricIcon,
} from '@/components/icons/metric-icons';
import { Gauge } from '@/components/health/gauge';
import { MetricTile } from '@/components/health/metric-tile';
import { CareMascot, MiniMascot } from '@/components/mascot/care-mascot';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Card, GlassCard } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { IconButton } from '@/components/ui/icon-button';
import { MeshBackground } from '@/components/ui/mesh-background';
import { OtpInput } from '@/components/ui/otp-input';
import { Sheet } from '@/components/ui/sheet';
import { Stepper } from '@/components/ui/stepper';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { colors } from '@/theme/tokens';

const ICON_NAMES: IconName[] = [
  'home', 'homeFilled', 'records', 'calendar', 'settings', 'menu', 'bell', 'back', 'chevronRight',
  'close', 'check', 'plus', 'search', 'arrowUpRight', 'send', 'document', 'image', 'mic', 'copy',
  'thumbUp', 'speaker', 'phone', 'alert', 'pulse', 'user', 'pill', 'more', 'sparkle',
];

const SWATCHES: (keyof typeof colors)[] = [
  'ink', 'muted', 'canvas', 'tile', 'violet', 'violet-soft', 'lavender', 'blue', 'blue-soft',
  'mint', 'mint-soft', 'pink', 'urgent-soft', 'today-soft', 'week-soft', 'emergency',
];

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: 12 }}>
      <Text variant="subheading" accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

/** Every design-system component in one place, for review on real devices. */
export default function DesignScreen() {
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sheetOpen, setSheetOpen] = useState(false);

  return (
    <View style={{ flex: 1 }}>
      <MeshBackground />
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 12, paddingBottom: insets.bottom + 40, paddingHorizontal: 18, gap: 28 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <IconButton
            icon="back"
            label="Back"
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/welcome'))}
            size={44}
          />
          <Text variant="title">Design system</Text>
        </View>

        <Section title="Type">
          <Card style={{ gap: 8 }}>
            <Text variant="display">Display 34</Text>
            <Text variant="title">Title 28</Text>
            <Text variant="heading">Heading 19</Text>
            <Text variant="subheading">Subheading 16</Text>
            <Text variant="body">Body 15. Answers come from checked hospital sources.</Text>
            <Text variant="label">Label 13.5</Text>
            <Text variant="caption">Caption 12.5</Text>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4 }}>
              <Text variant="bigNumber">72</Text>
              <Text variant="label" color={colors.muted}>bpm</Text>
            </View>
          </Card>
        </Section>

        <Section title="Colour">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {SWATCHES.map((name) => (
              <View key={name} style={{ width: 74, gap: 4 }}>
                <View style={{ height: 44, borderRadius: 12, backgroundColor: colors[name], borderWidth: 1, borderColor: 'rgba(14,19,32,0.06)' }} />
                <Text variant="caption" numberOfLines={1}>{name}</Text>
              </View>
            ))}
          </View>
        </Section>

        <Section title="Care assistant">
          <Card style={{ alignItems: 'center', gap: 12 }}>
            <CareMascot size={170} />
            <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <MiniMascot />
              <Text variant="label">Chat avatar</Text>
            </View>
          </Card>
        </Section>

        <Section title="Buttons">
          <View style={{ gap: 10 }}>
            <Button title="Confirm booking" />
            <Button title="Other times" variant="secondary" />
            <Button title="Ask the care assistant" variant="assistant" icon={<Icon name="sparkle" size={18} color="#FFFFFF" />} />
            <Button title="Continue with email" variant="secondary" icon={<Icon name="document" size={18} />} />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button title="Small" size="md" style={{ flex: 1 }} />
              <Button title="Loading" size="md" loading style={{ flex: 1 }} />
              <Button title="Disabled" size="md" variant="secondary" disabled style={{ flex: 1 }} />
            </View>
            <View style={{ backgroundColor: colors.emergency, padding: 14, borderRadius: 20 }}>
              <Button title="Call emergency" variant="inverse" icon={<Icon name="phone" size={20} color={colors.urgent} strokeWidth={2} />} />
            </View>
          </View>
        </Section>

        <Section title="Icon buttons">
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <IconButton icon="menu" label="Menu" />
            <IconButton icon="bell" label="Notifications" badge />
            <IconButton icon="arrowUpRight" label="Open" variant="dark" iconSize={18} />
            <IconButton icon="plus" label="Add" variant="outline" size={40} />
            <IconButton icon="close" label="Close" variant="soft" size={40} />
          </View>
        </Section>

        <Section title="Chips">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Chip tone="glass" size="md" label="Care assistant" icon={<Icon name="sparkle" size={15} color="#0E1320" />} />
            <Chip tone="verified" check label="Checked against 3 sources" />
            <Chip tone="ai" label="Written by AI" />
            <Chip tone="urgent" dot label="Urgent" />
            <Chip tone="today" dot label="Today" />
            <Chip tone="week" dot label="This week" />
            <Chip tone="prescription" label="Prescription needed" />
            <Chip tone="otc" label="Over the counter" />
          </View>
        </Section>

        <Section title="Avatars">
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <Avatar name="Vikram Nair" size={48} />
            <Avatar name="Dr Sana Qureshi" size={42} />
            <Avatar name="Asha Rao" size={40} />
            <Avatar name="Fatima Sheikh" size={36} />
            <Avatar name="Joseph D'Souza" size={34} />
          </View>
        </Section>

        <Section title="Icons">
          <Card style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
            {ICON_NAMES.map((name) => (
              <View key={name} accessibilityLabel={name} style={{ width: 28, alignItems: 'center' }}>
                <Icon name={name} size={22} color={name.startsWith('sparkle') ? colors.violet : colors.ink} />
              </View>
            ))}
          </Card>
          <View style={{ flexDirection: 'row', gap: 14 }}>
            <HeartMetricIcon size={40} />
            <SleepMetricIcon size={40} />
            <SugarMetricIcon size={40} />
            <PressureMetricIcon size={40} />
          </View>
        </Section>

        <Section title="Health">
          <Card radius={32} style={{ gap: 14 }}>
            <Gauge value={12} max={14} label="Medicine doses taken" />
            <View style={{ flexDirection: 'row', gap: 9 }}>
              <MetricTile icon={<HeartMetricIcon />} label="Heart" parts={[{ value: '72', unit: 'bpm' }]} />
              <MetricTile icon={<SleepMetricIcon />} label="Sleep" parts={[{ value: '7', unit: 'h' }, { value: '45', unit: 'm' }]} />
              <MetricTile icon={<SugarMetricIcon />} label="Sugar" parts={[{ value: '126', unit: 'mg/dL' }]} />
            </View>
          </Card>
        </Section>

        <Section title="Cards">
          <GlassCard radius={24}>
            <Text variant="subheading">Glass card</Text>
            <Text variant="body" color={colors.muted}>Frosted over the background on iOS and web.</Text>
          </GlassCard>
          <Card>
            <Text variant="subheading">Solid card</Text>
            <Text variant="body" color={colors.muted}>For dense content like the health overview.</Text>
          </Card>
        </Section>

        <Section title="Forms">
          <Stepper current={3} total={8} label="Health history" />
          <TextField label="Email" placeholder="you@example.com" keyboardType="email-address" autoCapitalize="none" value={email} onChangeText={setEmail} helper="We'll send a 6-digit code." />
          <TextField label="Weight" placeholder="72" keyboardType="numeric" error="Enter a weight between 2 and 300 kg." />
          <Text variant="label">Code from your email</Text>
          <OtpInput value={code} onChange={setCode} />
        </Section>

        <Section title="Sheet">
          <Button title="Open a source sheet" variant="secondary" onPress={() => setSheetOpen(true)} />
        </Section>
      </ScrollView>

      <Sheet visible={sheetOpen} onClose={() => setSheetOpen(false)} title="Drug interactions: telmisartan">
        <Text variant="caption">Hospital drug reference, reviewed Oct 2026</Text>
        <View style={{ padding: 14, borderRadius: 18, backgroundColor: '#F5F3FF' }}>
          <Text variant="body">
            “NSAIDs such as ibuprofen may reduce the effect of telmisartan and raise the risk of kidney injury.”
          </Text>
        </View>
      </Sheet>
    </View>
  );
}
