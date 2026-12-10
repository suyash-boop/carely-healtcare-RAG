import { useSession } from '@/features/auth/session-store';
import { HomeScreen } from '@/features/home/home-screen';
import { sampleHome } from '@/features/home/sample-data';
import { usePatientOnboarding } from '@/features/onboarding/patient-steps';

// The greeting uses the signed-in patient's name; health figures stay sample data until
// Phase 3 connects the home screen to readings and medicines.
export default function PatientHome() {
  const isPatient = useSession((s) => s.user?.role === 'patient');
  const { data } = usePatientOnboarding({ enabled: isPatient });
  const firstName = data?.first_name ?? sampleHome.firstName;
  const fullName = data?.first_name ? `${data.first_name} ${data.last_name ?? ''}`.trim() : sampleHome.fullName;
  return <HomeScreen data={{ ...sampleHome, firstName, fullName }} />;
}
