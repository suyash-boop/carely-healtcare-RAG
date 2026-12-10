import { zodResolver } from '@hookform/resolvers/zod';
import { router } from 'expo-router';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';

import { FormScreen } from '@/components/layout/form-screen';
import { TextField } from '@/components/ui/text-field';
import { usePendingSignIn } from '@/features/auth/pending-sign-in';
import { api, errorMessage } from '@/lib/api/client';

const schema = z.object({ email: z.string().trim().email('Enter a valid email address.') });
type Form = z.infer<typeof schema>;

export default function EmailSignIn() {
  const [error, setError] = useState<string | null>(null);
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
      title="What's your email?"
      subtitle="We'll send you a 6-digit code. No password needed."
      primary={{ title: 'Send code', onPress: submit, loading: formState.isSubmitting }}
      error={error}
    >
      <Controller
        control={control}
        name="email"
        render={({ field, fieldState }) => (
          <TextField
            label="Email"
            placeholder="you@example.com"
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
          />
        )}
      />
    </FormScreen>
  );
}
