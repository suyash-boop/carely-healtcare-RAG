import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Stop } from 'react-native-svg';

import { FormScreen } from '@/components/layout/form-screen';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Text } from '@/components/ui/text';
import { routeFor } from '@/features/auth/routing';
import { useSession } from '@/features/auth/session-store';
import { useAuth } from '@/features/auth/use-auth';
import { api, errorMessage } from '@/lib/api/client';
import { colors, shadows } from '@/theme/tokens';

type Role = 'patient' | 'doctor';

function PatientArt() {
  return (
    <Svg width={64} height={64} viewBox="0 0 64 64">
      <Defs>
        <RadialGradient id="pBg" cx="0.35" cy="0.3" r="0.8">
          <Stop offset="0" stopColor="#F1EEFF" />
          <Stop offset="1" stopColor="#D6CFFF" />
        </RadialGradient>
        <LinearGradient id="pFg" x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor="#FF8AA4" />
          <Stop offset="1" stopColor="#F0507A" />
        </LinearGradient>
      </Defs>
      <Circle cx="32" cy="32" r="32" fill="url(#pBg)" />
      <Path d="M32 47s-14-8.6-14-18.6a7.8 7.8 0 0 1 14-4.8 7.8 7.8 0 0 1 14 4.8C46 38.4 32 47 32 47z" fill="url(#pFg)" />
      <Path d="M21.5 30.5h5l2.6-4.6 4 8.4 2.6-3.8h6.8" fill="none" stroke="#FFFFFF" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

function DoctorArt() {
  return (
    <Svg width={64} height={64} viewBox="0 0 64 64">
      <Defs>
        <RadialGradient id="dBg" cx="0.35" cy="0.3" r="0.8">
          <Stop offset="0" stopColor="#E4EFFF" />
          <Stop offset="1" stopColor="#BFD7FF" />
        </RadialGradient>
        <LinearGradient id="dFg" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor="#6FA6FF" />
          <Stop offset="1" stopColor="#2F64D8" />
        </LinearGradient>
      </Defs>
      <Circle cx="32" cy="32" r="32" fill="url(#dBg)" />
      <Path d="M22 16v11a8 8 0 0 0 16 0V16" fill="none" stroke="url(#dFg)" strokeWidth={3.4} strokeLinecap="round" />
      <Path d="M30 35v4a9 9 0 0 0 18 0v-4" fill="none" stroke="url(#dFg)" strokeWidth={3.4} strokeLinecap="round" />
      <Circle cx="48" cy="31" r="5" fill="url(#dFg)" />
      <Circle cx="48" cy="31" r="1.8" fill="#FFFFFF" />
    </Svg>
  );
}

function RoleCard({
  selected,
  onPress,
  title,
  description,
  art,
  testID,
}: {
  selected: boolean;
  onPress: () => void;
  title: string;
  description: string;
  art: React.ReactNode;
  testID?: string;
}) {
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${title}. ${description}`}
      testID={testID}
      pressedScale={0.98}
      style={[
        {
          flexDirection: 'row',
          alignItems: 'center',
          gap: 16,
          padding: 18,
          borderRadius: 24,
          backgroundColor: 'rgba(255,255,255,0.94)',
          borderWidth: 2,
          borderColor: selected ? colors.violet : 'transparent',
        },
        shadows.soft,
      ]}
    >
      {art}
      <View style={{ flex: 1, gap: 4 }}>
        <Text variant="heading">{title}</Text>
        <Text variant="caption" color={colors.muted} style={{ fontSize: 13.5, lineHeight: 19 }}>
          {description}
        </Text>
      </View>
      <View
        style={{
          width: 24,
          height: 24,
          borderRadius: 12,
          borderWidth: 2,
          borderColor: selected ? colors.violet : colors.line,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {selected ? <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: colors.violet }} /> : null}
      </View>
    </PressableScale>
  );
}

export default function ChooseRole() {
  const { t } = useTranslation(['auth', 'common']);
  const { signOut } = useAuth();
  const [role, setRole] = useState<Role | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!role) return;
    setBusy(true);
    setError(null);
    const { data, error: apiError } = await api.POST('/me/role', { body: { role } });
    setBusy(false);
    if (!data) {
      setError(errorMessage(apiError));
      return;
    }
    useSession.getState().setUser(data);
    router.replace(routeFor(data));
  };

  return (
    <FormScreen
      testID="screen-role"
      title={t('role.title')}
      subtitle={t('role.subtitle')}
      primary={{ title: t('common:continue'), onPress: submit, loading: busy, disabled: !role }}
      secondary={{ title: t('role.differentEmail'), onPress: signOut }}
      error={error}
      showBack={false}
    >
      <View style={{ gap: 14 }} accessibilityRole="radiogroup" accessibilityLabel={t('role.title')}>
        <RoleCard
          selected={role === 'patient'}
          onPress={() => setRole('patient')}
          title={t('role.patientTitle')}
          description={t('role.patientBody')}
          art={<PatientArt />}
          testID="role-patient"
        />
        <RoleCard
          selected={role === 'doctor'}
          onPress={() => setRole('doctor')}
          title={t('role.doctorTitle')}
          description={t('role.doctorBody')}
          art={<DoctorArt />}
          testID="role-doctor"
        />
      </View>
    </FormScreen>
  );
}
