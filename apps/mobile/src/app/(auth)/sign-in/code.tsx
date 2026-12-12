import { Redirect } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { FormScreen } from '@/components/layout/form-screen';
import { Chip } from '@/components/ui/chip';
import { OtpInput } from '@/components/ui/otp-input';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Text } from '@/components/ui/text';
import { usePendingSignIn } from '@/features/auth/pending-sign-in';
import { useAuth } from '@/features/auth/use-auth';
import { api, errorCode, errorMessage } from '@/lib/api/client';
import { colors } from '@/theme/tokens';

export default function CodeSignIn() {
  const email = usePendingSignIn((s) => s.email);
  // Arrived here without an email (e.g. a page reload on web): start again.
  if (!email) return <Redirect href="/sign-in/email" />;
  return <CodeForm email={email} />;
}

function CodeForm({ email }: { email: string }) {
  const { t } = useTranslation(['auth', 'common']);
  const pending = usePendingSignIn.getState();
  const { startSession } = useAuth();

  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [devCode, setDevCode] = useState(pending.devCode ?? undefined);
  const [wait, setWait] = useState(pending.resendAfter);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const verify = async (value: string) => {
    if (value.length !== 6 || busy) return;
    setBusy(true);
    setError(null);
    const { data, error: apiError } = await api.POST('/auth/email/verify', { body: { email, code: value } });
    if (data) {
      // Don't clear the pending sign-in here: this screen would re-render and redirect back
      // to the email screen before navigation finishes. Sign-out clears it.
      await startSession(data);
      return;
    }
    setBusy(false);
    setCode('');
    const reason = errorCode(apiError);
    if (reason === 'code_expired' || reason === 'code_attempts_exceeded') setWait(0);
    const left = (apiError as { error?: { details?: { attempts_left?: number } } })?.error?.details?.attempts_left;
    setError(left !== undefined ? `${errorMessage(apiError)} ${t('code.triesLeft', { count: left })}` : errorMessage(apiError));
  };

  const resend = async () => {
    setError(null);
    const { data, error: apiError } = await api.POST('/auth/email/start', { body: { email } });
    if (data) {
      setWait(data.resend_after_seconds);
      setDevCode(data.dev_code ?? undefined);
      setCode('');
    } else {
      setError(errorMessage(apiError));
    }
  };

  return (
    <FormScreen
      testID="screen-sign-in-code"
      title={t('code.title')}
      subtitle={t('code.subtitle', { email })}
      primary={{ title: t('common:continue'), onPress: () => verify(code), loading: busy, disabled: code.length !== 6 }}
      error={error}
    >
      <OtpInput value={code} onChange={setCode} onComplete={verify} autoFocus error={!!error} testID="otp-input" />

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', columnGap: 6 }}>
        <Text variant="body" color={colors.muted}>{t('code.notReceived')}</Text>
        {wait > 0 ? (
          <Text variant="bodyMedium" color={colors.subtle}>{t('code.sendAgainIn', { seconds: wait })}</Text>
        ) : (
          <PressableScale
            onPress={resend}
            accessibilityRole="button"
            hitSlop={{ top: 4, bottom: 4, left: 8, right: 8 }}
            testID="code-resend"
            style={{ paddingVertical: 8 }}
          >
            <Text variant="bodyMedium" color={colors['blue-deep']}>{t('code.sendNew')}</Text>
          </PressableScale>
        )}
      </View>

      {devCode ? (
        <Chip
          tone="ai"
          size="md"
          label={t('code.devCode', { code: devCode })}
          testID="dev-code"
          onPress={() => {
            setCode(devCode);
            verify(devCode);
          }}
          style={{ alignSelf: 'center' }}
        />
      ) : null}
    </FormScreen>
  );
}
