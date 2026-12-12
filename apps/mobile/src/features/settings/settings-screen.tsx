import Constants from 'expo-constants';

import { useAuth } from '@/features/auth/use-auth';

import { GroupCard, ProfileCard, SectionHeader, SettingsFrame, SettingsRow } from './components';

/**
 * Account basics for admins (English only). Patients and doctors have their own screens:
 * see patient-settings.tsx and doctor-settings.tsx.
 */
export function SettingsScreen() {
  const { user, signOut, signOutEverywhere } = useAuth();
  return (
    <SettingsFrame title="Settings" variant="clinic">
      <ProfileCard variant="clinic" name={user?.email ?? 'Not signed in'} headline="Admin account" />
      <SectionHeader title="About" />
      <GroupCard>
        <SettingsRow icon="info" tone="slate" title="App version" value={Constants.expoConfig?.version ?? '–'} />
        <SettingsRow icon="logout" tone="slate" title="Sign out" onPress={() => void signOut()} testID="settings-sign-out" />
        <SettingsRow
          icon="shield"
          tone="slate"
          title={"Sign out of all devices"}
          subtitle={"Ends every session, on phones and computers"}
          onPress={() => void signOutEverywhere()}
          testID="settings-sign-out-everywhere"
        />
      </GroupCard>
    </SettingsFrame>
  );
}
