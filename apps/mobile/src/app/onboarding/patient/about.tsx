import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { View } from 'react-native';
import { z } from 'zod';

import { FormScreen } from '@/components/layout/form-screen';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { useAuth } from '@/features/auth/use-auth';
import { formatDateInput, isoToDisplay, parseDob } from '@/features/onboarding/date';
import { usePatientOnboarding, usePatientStep } from '@/features/onboarding/patient-steps';
import { api } from '@/lib/api/client';
import { colors } from '@/theme/tokens';

const SEX = [
  { value: 'female', label: 'Female' },
  { value: 'male', label: 'Male' },
  { value: 'other', label: 'Other' },
  { value: 'undisclosed', label: 'Prefer not to say' },
] as const;

const LANGUAGES = [
  { value: 'en', label: 'English' },
  { value: 'hi', label: 'हिन्दी' },
  { value: 'bn', label: 'বাংলা' },
  { value: 'mr', label: 'मराठी' },
  { value: 'ta', label: 'தமிழ்' },
  { value: 'te', label: 'తెలుగు' },
  { value: 'gu', label: 'ગુજરાતી' },
  { value: 'kn', label: 'ಕನ್ನಡ' },
  { value: 'ml', label: 'മലയാളം' },
  { value: 'pa', label: 'ਪੰਜਾਬੀ' },
];

const schema = z.object({
  first_name: z.string().trim().min(1, 'Enter your first name.').max(60),
  last_name: z.string().trim().min(1, 'Enter your last name.').max(60),
  dob: z.string().refine((v) => parseDob(v) !== null, 'Enter a real date as DD/MM/YYYY.'),
  sex: z.enum(['female', 'male', 'other', 'undisclosed'], { message: 'Choose one.' }),
  preferred_language: z.string().min(2),
});
type Form = z.infer<typeof schema>;

export default function About() {
  const { data } = usePatientOnboarding();
  const { signOut } = useAuth();
  const { run, busy, error, progress } = usePatientStep('about');
  const { control, handleSubmit } = useForm<Form>({
    resolver: zodResolver(schema),
    values: {
      first_name: data?.first_name ?? '',
      last_name: data?.last_name ?? '',
      dob: isoToDisplay(data?.date_of_birth),
      sex: (data?.sex as Form['sex']) ?? (undefined as unknown as Form['sex']),
      preferred_language: data?.preferred_language ?? 'en',
    },
  });

  const submit = handleSubmit((f) =>
    run(() =>
      api.PUT('/patient/onboarding/about', {
        body: {
          first_name: f.first_name,
          last_name: f.last_name,
          date_of_birth: parseDob(f.dob)!,
          sex: f.sex,
          preferred_language: f.preferred_language,
        },
      }),
    ),
  );

  return (
    <FormScreen
      title="Let's get to know you"
      subtitle="Your care team and assistant use this to look after you properly."
      step={progress}
      primary={{ title: 'Continue', onPress: submit, loading: busy }}
      secondary={{ title: 'Sign out', onPress: signOut }}
      error={error}
      showBack={false}
    >
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Controller
            control={control}
            name="first_name"
            render={({ field, fieldState }) => (
              <TextField label="First name" autoComplete="given-name" textContentType="givenName" value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} />
            )}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Controller
            control={control}
            name="last_name"
            render={({ field, fieldState }) => (
              <TextField label="Last name" autoComplete="family-name" textContentType="familyName" value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} />
            )}
          />
        </View>
      </View>

      <Controller
        control={control}
        name="dob"
        render={({ field, fieldState }) => (
          <TextField
            label="Date of birth"
            placeholder="DD/MM/YYYY"
            keyboardType="number-pad"
            autoComplete="birthdate-full"
            value={field.value}
            onChangeText={(t) => field.onChange(formatDateInput(t))}
            onBlur={field.onBlur}
            error={fieldState.error?.message}
          />
        )}
      />

      <Controller
        control={control}
        name="sex"
        render={({ field, fieldState }) => (
          <View style={{ gap: 6 }}>
            <ChoiceChips label="Sex" choices={[...SEX]} value={field.value} onChange={field.onChange} />
            {fieldState.error ? <Text variant="caption" color={colors.urgent}>{fieldState.error.message}</Text> : null}
          </View>
        )}
      />

      <Controller
        control={control}
        name="preferred_language"
        render={({ field }) => (
          <ChoiceChips label="Language for your care assistant" choices={LANGUAGES} value={field.value} onChange={field.onChange} />
        )}
      />
    </FormScreen>
  );
}
