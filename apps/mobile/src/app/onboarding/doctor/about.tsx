import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';

import { FormScreen } from '@/components/layout/form-screen';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { useAuth } from '@/features/auth/use-auth';
import { useDoctorOnboarding, useDoctorStep } from '@/features/onboarding/doctor-steps';
import { api } from '@/lib/api/client';
import { colors } from '@/theme/tokens';

const LANGUAGES = ['English', 'Hindi', 'Bengali', 'Marathi', 'Tamil', 'Telugu', 'Gujarati', 'Kannada', 'Malayalam', 'Punjabi', 'Urdu'].map(
  (v) => ({ value: v, label: v }),
);

const schema = z.object({
  full_name: z.string().trim().min(2, 'Enter your name as patients should see it.').max(120),
  gender: z.enum(['female', 'male', 'other', 'undisclosed']).nullable(),
  languages: z.array(z.string()).min(1, 'Choose at least one language.'),
});
type Form = z.infer<typeof schema>;

export default function DoctorAbout() {
  const { data } = useDoctorOnboarding();
  const { signOut } = useAuth();
  const { run, busy, error, progress } = useDoctorStep('about');
  const { control, handleSubmit } = useForm<Form>({
    resolver: zodResolver(schema),
    values: {
      full_name: data?.full_name ?? '',
      gender: (data?.gender as Form['gender']) ?? null,
      languages: data?.languages?.length ? data.languages : ['English'],
    },
  });

  const submit = handleSubmit((f) => run(() => api.PUT('/doctor/onboarding/about', { body: f })));

  return (
    <FormScreen
      title="Tell patients about you"
      subtitle="This is how you'll appear when patients book with you."
      step={progress}
      primary={{ title: 'Continue', onPress: submit, loading: busy }}
      secondary={{ title: 'Sign out', onPress: signOut }}
      error={error}
      showBack={false}
    >
      {data?.verification_status === 'rejected' && data.rejection_reason ? (
        <Text variant="label" color={colors.urgent} style={{ backgroundColor: colors['urgent-soft'], padding: 12, borderRadius: 14 }}>
          We couldn&apos;t verify your account: {data.rejection_reason}
        </Text>
      ) : null}
      <Controller
        control={control}
        name="full_name"
        render={({ field, fieldState }) => (
          <TextField label="Full name" placeholder="Dr Asha Kulkarni" autoCapitalize="words" textContentType="name" value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} />
        )}
      />
      <Controller
        control={control}
        name="gender"
        render={({ field }) => (
          <ChoiceChips
            label="Gender (optional)"
            choices={[
              { value: 'female', label: 'Female' },
              { value: 'male', label: 'Male' },
              { value: 'other', label: 'Other' },
              { value: 'undisclosed', label: 'Prefer not to say' },
            ]}
            value={field.value}
            onChange={field.onChange}
          />
        )}
      />
      <Controller
        control={control}
        name="languages"
        render={({ field, fieldState }) => (
          <>
            <ChoiceChips multiple label="Languages you consult in" choices={LANGUAGES} value={field.value} onChange={field.onChange} />
            {fieldState.error ? <Text variant="caption" color={colors.urgent}>{fieldState.error.message}</Text> : null}
          </>
        )}
      />
    </FormScreen>
  );
}
