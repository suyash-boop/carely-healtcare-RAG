import { Tabs } from 'expo-router';

import { PillTabBar } from '@/components/navigation/pill-tab-bar';
import { RequireRole } from '@/features/auth/guard';

/** Doctor tabs: the same split pill bar as patients, with the copilot as the violet centre. */
export default function DoctorLayout() {
  return (
    <RequireRole role="doctor">
      <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <PillTabBar {...props} />}>
        <Tabs.Screen name="queue" options={{ title: 'Queue' }} />
        <Tabs.Screen name="patients" options={{ title: 'Patients' }} />
        <Tabs.Screen name="copilot" options={{ title: 'Copilot' }} />
        <Tabs.Screen name="schedule" options={{ title: 'Schedule' }} />
        <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
      </Tabs>
    </RequireRole>
  );
}
