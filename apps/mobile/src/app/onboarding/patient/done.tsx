import { router } from 'expo-router';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icons/icon';
import { CareMascot } from '@/components/mascot/care-mascot';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { MeshBackground } from '@/components/ui/mesh-background';
import { Text } from '@/components/ui/text';
import { usePatientOnboarding } from '@/features/onboarding/patient-steps';
import { colors } from '@/theme/tokens';

export default function PatientDone() {
  const insets = useSafeAreaInsets();
  const { data } = usePatientOnboarding();
  const allergyCount = data?.allergies.length ?? 0;
  const medicineCount = data?.medicines.length ?? 0;

  return (
    <View style={{ flex: 1 }}>
      <MeshBackground />
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28, gap: 16 }}>
        <CareMascot size={190} />
        <Text variant="display" align="center" accessibilityRole="header">
          You&apos;re all set{data?.first_name ? `, ${data.first_name}` : ''}
        </Text>
        <Text variant="body" align="center" color={colors.muted} style={{ maxWidth: 320 }}>
          Your care assistant now knows your health basics, so its answers are about you, not people in general.
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 4 }}>
          <Chip tone="verified" check label={data?.no_known_allergies ? 'No known allergies' : `${allergyCount} ${allergyCount === 1 ? 'allergy' : 'allergies'} saved`} />
          <Chip tone="verified" check label={data?.no_current_medicines ? 'No regular medicines' : `${medicineCount} ${medicineCount === 1 ? 'medicine' : 'medicines'} saved`} />
          {data?.consent?.ai_records ? <Chip tone="ai" icon={<Icon name="sparkle" size={12} color={colors['violet-deep']} />} label="Personalised answers on" /> : null}
        </View>
      </View>
      <View style={{ paddingHorizontal: 20, paddingBottom: Math.max(insets.bottom, 16) + 8 }}>
        <Button title="Go to my home" onPress={() => router.replace('/patient/home')} fullWidth />
      </View>
    </View>
  );
}
