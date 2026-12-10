import { HomeScreen } from '@/features/home/home-screen';
import { sampleHome } from '@/features/home/sample-data';

// Sample data until Phase 3 connects the home screen to the API.
export default function PatientHome() {
  return <HomeScreen data={sampleHome} />;
}
