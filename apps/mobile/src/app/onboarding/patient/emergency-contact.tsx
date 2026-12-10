import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';

import { FormScreen } from '@/components/layout/form-screen';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { usePatientOnboarding, usePatientStep } from '@/features/onboarding/patient-steps';
import { api } from '@/lib/api/client';
import { colors } from '@/theme/tokens';

const RELATIONSHIPS = ['Spouse or partner', 'Parent', 'Child', 'Sibling', 'Friend', 'Other'].map((v) => ({ value: v, label: v }));

const schema = z.object({
  name: z.string().trim().min(1, 'Enter their name.').max(120),
  relationship: z.string().min(1, 'Choose how you know them.'),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9 ()-]{7,20}$/, 'Enter a phone number, e.g. +91 98765 43210.'),
});
type Form = z.infer<typeof schema>;

export default function EmergencyContact() {
  const { data } = usePatientOnboarding();
  const { run, skip, busy, error, progress } = usePatientStep('emergency_contact');
  const { control, handleSubmit } = useForm<Form>({
    resolver: zodResolver(schema),
    values: {
      name: data?.emergency_contact?.name ?? '',
      relationship: data?.emergency_contact?.relationship ?? '',
      phone: data?.emergency_contact?.phone ?? '',
    },
  });

  const submit = handleSubmit((f) => run(() => api.PUT('/patient/onboarding/emergency-contact', { body: f })));

  return (
    <FormScreen
      title="Who should we call in an emergency?"
      subtitle="Only used if you can't speak for yourself."
      step={progress}
      primary={{ title: 'Continue', onPress: submit, loading: busy }}
      secondary={{ title: 'Skip for now', onPress: skip }}
      error={error}
    >
      <Controller
        control={control}
        name="name"
        render={({ field, fieldState }) => (
          <TextField label="Their name" autoCapitalize="words" value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} />
        )}
      />
      <Controller
        control={control}
        name="relationship"
        render={({ field, fieldState }) => (
          <>
            <ChoiceChips label="They are your" choices={RELATIONSHIPS} value={field.value} onChange={field.onChange} />
            {fieldState.error ? <Text variant="caption" color={colors.urgent}>{fieldState.error.message}</Text> : null}
          </>
        )}
      />
      <Controller
        control={control}
        name="phone"
        render={({ field, fieldState }) => (
          <TextField label="Phone number" placeholder="+91 98765 43210" keyboardType="phone-pad" textContentType="telephoneNumber" autoComplete="tel" value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} />
        )}
      />
    </FormScreen>
  );
}
