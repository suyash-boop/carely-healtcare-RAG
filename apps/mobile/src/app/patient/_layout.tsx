import { Tabs } from 'expo-router';

import { PillTabBar } from '@/components/navigation/pill-tab-bar';
import { RequireRole } from '@/features/auth/guard';

export default function PatientLayout() {
  return (
    <RequireRole role="patient">
      <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <PillTabBar {...props} />}>
        <Tabs.Screen name="home" options={{ title: 'Home' }} />
        <Tabs.Screen name="records" options={{ title: 'Health records' }} />
        <Tabs.Screen name="assistant" options={{ title: 'Ask the care assistant' }} />
        <Tabs.Screen name="visits" options={{ title: 'Appointments' }} />
        <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
      </Tabs>
    </RequireRole>
  );
}
