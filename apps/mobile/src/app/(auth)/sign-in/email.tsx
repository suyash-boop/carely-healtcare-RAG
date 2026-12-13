import { zodResolver } from '@hookform/resolvers/zod';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';

import { FormScreen } from '@/components/layout/form-screen';
import { TextField } from '@/components/ui/text-field';
import { DemoSignIn } from '@/features/auth/demo-sign-in';
import { usePendingSignIn } from '@/features/auth/pending-sign-in';
import { api, errorMessage } from '@/lib/api/client';

type Form = { email: string };

export default function EmailSignIn() {
  const { t } = useTranslation('auth');
  const [error, setError] = useState<string | null>(null);
  const schema = useMemo(() => z.object({ email: z.string().trim().email(t('email.invalid')) }), [t]);
  const { control, handleSubmit, formState } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: { email: '' },
  });

  const submit = handleSubmit(async ({ email }) => {
    setError(null);
    const { data, error: apiError } = await api.POST('/auth/email/start', { body: { email } });
    if (!data) {
      setError(errorMessage(apiError));
      return;
    }
    usePendingSignIn.getState().set({
      email: email.toLowerCase(),
      resendAfter: data.resend_after_seconds,
      devCode: data.dev_code ?? null,
    });
    router.push('/sign-in/code');
  });

  return (
    <FormScreen
      testID="screen-sign-in-email"
      title={t('email.title')}
      subtitle={t('email.subtitle')}
      primary={{ title: t('email.sendCode'), onPress: submit, loading: formState.isSubmitting }}
      error={error}
    >
      <Controller
        control={control}
        name="email"
        render={({ field, fieldState }) => (
          <TextField
            label={t('email.label')}
            placeholder={t('email.placeholder')}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            textContentType="emailAddress"
            autoFocus
            returnKeyType="send"
            onSubmitEditing={() => submit()}
            value={field.value}
            onChangeText={field.onChange}
            onBlur={field.onBlur}
            error={fieldState.error?.message}
            testID="email-input"
          />
        )}
      />
      {/* TEMPORARY (live demos): shows only while the server has demo sign-in switched on. */}
      <DemoSignIn />
    </FormScreen>
  );
}
