import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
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
  const { t } = useTranslation('onboarding');
  const insets = useSafeAreaInsets();
  const { data } = usePatientOnboarding();
  const allergyCount = data?.allergies.length ?? 0;
  const medicineCount = data?.medicines.length ?? 0;

  return (
    <View style={{ flex: 1 }} testID="onboarding-done">
      <MeshBackground />
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28, gap: 16 }}>
        <CareMascot size={190} />
        <Text variant="display" align="center" accessibilityRole="header">
          {data?.first_name ? t('done.titleNamed', { name: data.first_name }) : t('done.title')}
        </Text>
        <Text variant="body" align="center" color={colors.muted} style={{ maxWidth: 320 }}>
          {t('done.body')}
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 4 }}>
          <Chip tone="verified" check label={data?.no_known_allergies ? t('done.noAllergies') : t('done.allergiesSaved', { count: allergyCount })} />
          <Chip tone="verified" check label={data?.no_current_medicines ? t('done.noMedicines') : t('done.medicinesSaved', { count: medicineCount })} />
          {data?.consent?.ai_records ? <Chip tone="ai" icon={<Icon name="sparkle" size={12} color={colors['violet-deep']} />} label={t('done.aiOn')} /> : null}
        </View>
      </View>
      <View style={{ paddingHorizontal: 20, paddingBottom: Math.max(insets.bottom, 16) + 8 }}>
        <Button title={t('done.goHome')} onPress={() => router.replace('/patient/home')} testID="onboarding-go-home" fullWidth />
      </View>
    </View>
  );
}
