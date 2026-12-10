import { Redirect } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';

import { DOCTOR_STEPS, useDoctorOnboarding } from '@/features/onboarding/doctor-steps';
import { colors } from '@/theme/tokens';

/** Resumes doctor onboarding, or shows the verification status once submitted. */
export default function DoctorOnboardingIndex() {
  const { data } = useDoctorOnboarding();
  if (!data) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.canvas }}>
        <ActivityIndicator />
      </View>
    );
  }
  if (data.verification_status === 'pending' || data.verification_status === 'approved') {
    return <Redirect href="/onboarding/doctor/status" />;
  }
  const next = DOCTOR_STEPS.find((s) => s.key === data.next_step) ?? DOCTOR_STEPS[DOCTOR_STEPS.length - 1]!;
  return <Redirect href={next.route} />;
}
