import { Tabs } from 'expo-router';

import { PillTabBar } from '@/components/navigation/pill-tab-bar';
import { RequireRole } from '@/features/auth/guard';

/** Admin tabs: doctor sign-up reviews, the knowledge base library, a search playground,
 * and retrieval quality. */
export default function AdminLayout() {
  return (
    <RequireRole role="admin">
      <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <PillTabBar {...props} />}>
        <Tabs.Screen name="doctors" options={{ title: 'Doctors' }} />
        <Tabs.Screen name="library" options={{ title: 'Library' }} />
        <Tabs.Screen name="search" options={{ title: 'Try a search' }} />
        <Tabs.Screen name="quality" options={{ title: 'Search quality' }} />
        <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
      </Tabs>
    </RequireRole>
  );
}
