import { Redirect } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';

import { PATIENT_STEPS, usePatientOnboarding } from '@/features/onboarding/patient-steps';
import { colors } from '@/theme/tokens';

/** Resumes onboarding at the first unfinished step. */
export default function PatientOnboardingIndex() {
  const { data } = usePatientOnboarding();
  if (!data) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.canvas }}>
        <ActivityIndicator />
      </View>
    );
  }
  const next = PATIENT_STEPS.find((s) => s.key === data.next_step) ?? PATIENT_STEPS[PATIENT_STEPS.length - 1]!;
  return <Redirect href={next.route} />;
}
