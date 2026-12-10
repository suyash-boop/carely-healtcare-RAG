import { Tabs } from 'expo-router';

import { RequireRole } from '@/features/auth/guard';
import { colors, fonts } from '@/theme/tokens';

// Plain tab bar until the doctor screens are redesigned for phones in Phase 4.
export default function DoctorLayout() {
  return (
    <RequireRole role="doctor">
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: colors.ink,
          tabBarInactiveTintColor: colors.subtle,
          tabBarLabelStyle: { fontFamily: fonts.medium },
          tabBarIcon: () => null,
        }}
      >
        <Tabs.Screen name="queue" options={{ title: 'Queue' }} />
        <Tabs.Screen name="patients" options={{ title: 'Patients' }} />
        <Tabs.Screen name="copilot" options={{ title: 'Copilot' }} />
        <Tabs.Screen name="schedule" options={{ title: 'Schedule' }} />
        <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
      </Tabs>
    </RequireRole>
  );
}
