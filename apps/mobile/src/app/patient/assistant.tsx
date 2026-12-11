import { Redirect } from 'expo-router';

/** The centre tab opens the full-screen chat; this route only exists for the tab bar. */
export default function PatientAssistant() {
  return <Redirect href="/assistant" />;
}
