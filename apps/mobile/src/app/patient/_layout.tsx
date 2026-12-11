import { router, Tabs } from 'expo-router';
import { useTranslation } from 'react-i18next';

import { PillTabBar } from '@/components/navigation/pill-tab-bar';
import { RequireRole } from '@/features/auth/guard';

export default function PatientLayout() {
  const { t } = useTranslation('home');
  return (
    <RequireRole role="patient">
      <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <PillTabBar {...props} />}>
        <Tabs.Screen name="home" options={{ title: t('tabs.home') }} />
        <Tabs.Screen name="records" options={{ title: t('tabs.records') }} />
        <Tabs.Screen
          name="assistant"
          options={{ title: t('tabs.assistant') }}
          listeners={{
            tabPress: (e) => {
              // The chat opens full screen, above the tabs, with its own input bar.
              e.preventDefault();
              router.push('/assistant');
            },
          }}
        />
        <Tabs.Screen name="visits" options={{ title: t('tabs.visits') }} />
        <Tabs.Screen name="settings" options={{ title: t('tabs.settings') }} />
      </Tabs>
    </RequireRole>
  );
}
