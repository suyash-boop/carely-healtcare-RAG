import { Redirect } from 'expo-router';

// Phase 2 decides where to go from the session: welcome, onboarding, or the patient or doctor home.
export default function Index() {
  return <Redirect href="/welcome" />;
}
