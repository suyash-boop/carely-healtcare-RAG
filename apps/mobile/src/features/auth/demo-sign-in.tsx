// TEMPORARY, for live demos: one-tap sign-in to the accounts the server lists. Shows
// nothing unless the server has demo sign-in switched on (DEMO_SIGN_IN_EMAILS and
// DEMO_SIGN_IN_UNTIL), and the server switches it off by itself at that time.
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Icon } from '@/components/icons/icon';
import { Avatar } from '@/components/ui/avatar';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Text } from '@/components/ui/text';
import { api, errorMessage, type Schemas } from '@/lib/api/client';
import { colors, shadows } from '@/theme/tokens';

import { useAuth } from './use-auth';

type DemoAccount = Schemas['DemoAccountOut'];

const ROLE: Record<string, { label: string; tint: string; ink: string }> = {
  admin: { label: 'Admin', tint: colors['violet-soft'], ink: colors['violet-deep'] },
  doctor: { label: 'Doctor', tint: colors['blue-soft'], ink: colors['blue-deep'] },
  patient: { label: 'Patient', tint: colors['mint-soft'], ink: colors['mint-deep'] },
};

export function DemoSignIn() {
  const { startSession } = useAuth();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const accounts = useQuery({
    queryKey: ['auth', 'demo-accounts'],
    queryFn: async () => (await api.GET('/auth/demo-accounts')).data ?? [],
    staleTime: 60_000,
  });

  const list = accounts.data ?? [];
  if (list.length === 0) return null;

  const signIn = async (a: DemoAccount) => {
    setBusy(a.email);
    setError(null);
    const { data, error: apiError } = await api.POST('/auth/demo-sign-in', { body: { email: a.email } });
    if (!data) {
      setBusy(null);
      setError(errorMessage(apiError));
      return;
    }
    await startSession(data);
  };

  return (
    <View style={{ gap: 10, marginTop: 8 }} testID="demo-sign-in">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1, height: 1, backgroundColor: colors.line }} />
        <Text variant="label" color={colors.muted}>
          Or sign in straight away
        </Text>
        <View style={{ flex: 1, height: 1, backgroundColor: colors.line }} />
      </View>
      {list.map((a) => {
        const role = ROLE[a.role] ?? { label: a.role, tint: '#F2F4F7', ink: colors['ink-soft'] };
        const name = a.name ?? (a.role === 'admin' ? 'Hospital admin' : role.label);
        return (
          <PressableScale
            key={a.email}
            onPress={() => void signIn(a)}
            disabled={busy !== null}
            accessibilityRole="button"
            accessibilityLabel={`Sign in as ${name}, ${role.label}, ${a.email}`}
            testID={`demo-sign-in-${a.role}`}
            style={[
              {
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                padding: 12,
                borderRadius: 20,
                backgroundColor: 'rgba(255,255,255,0.92)',
                borderWidth: 1,
                borderColor: 'rgba(255,255,255,1)',
                opacity: busy && busy !== a.email ? 0.5 : 1,
              },
              shadows.soft,
            ]}
          >
            <Avatar name={name} size={42} decorative />
            <View style={{ flex: 1, gap: 2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text variant="subheading" numberOfLines={1} style={{ flexShrink: 1 }}>
                  {name}
                </Text>
                <View style={{ paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: role.tint }}>
                  <Text variant="caption" color={role.ink}>
                    {role.label}
                  </Text>
                </View>
              </View>
              <Text variant="caption" color={colors.muted} numberOfLines={1}>
                {a.email}
              </Text>
            </View>
            {busy === a.email ? (
              <ActivityIndicator color={colors.violet} />
            ) : (
              <Icon name="chevronRight" size={18} color={colors.subtle} />
            )}
          </PressableScale>
        );
      })}
      {error ? (
        <Text variant="label" color={colors.urgent} accessibilityLiveRegion="assertive">
          {error}
        </Text>
      ) : null}
    </View>
  );
}
