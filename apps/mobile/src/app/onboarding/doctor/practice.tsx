import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { z } from 'zod';

import { FormScreen } from '@/components/layout/form-screen';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { useDoctorOnboarding, useDoctorStep } from '@/features/onboarding/doctor-steps';
import { api } from '@/lib/api/client';
import { colors } from '@/theme/tokens';

const schema = z.object({
  hospital: z.string().trim().min(2, 'Enter the hospital or clinic.').max(120),
  department: z.string().trim().min(2, 'Enter your department.').max(120),
  consultation_types: z.array(z.enum(['in_person', 'video'])).min(1, 'Choose at least one.'),
});
type Form = z.infer<typeof schema>;

export default function DoctorPractice() {
  const { data } = useDoctorOnboarding();
  const { run, busy, error, progress } = useDoctorStep('practice');
  const { control, handleSubmit } = useForm<Form>({
    resolver: zodResolver(schema),
    values: {
      hospital: data?.hospital ?? '',
      department: data?.department ?? '',
      consultation_types: (data?.consultation_types as Form['consultation_types']) ?? ['in_person'],
    },
  });

  const submit = handleSubmit((f) => run(() => api.PUT('/doctor/onboarding/practice', { body: f })));

  return (
    <FormScreen
      title="Where you work"
      subtitle="Patients see this when they book."
      step={progress}
      primary={{ title: 'Continue', onPress: submit, loading: busy }}
      error={error}
    >
      <Controller
        control={control}
        name="hospital"
        render={({ field, fieldState }) => (
          <TextField label="Hospital or clinic" autoCapitalize="words" value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} />
        )}
      />
      <Controller
        control={control}
        name="department"
        render={({ field, fieldState }) => (
          <TextField label="Department" placeholder="e.g. Orthopaedics OPD" autoCapitalize="words" value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} />
        )}
      />
      <Controller
        control={control}
        name="consultation_types"
        render={({ field, fieldState }) => (
          <>
            <ChoiceChips
              multiple
              label="How you consult"
              choices={[
                { value: 'in_person', label: 'In person' },
                { value: 'video', label: 'Video call' },
              ]}
              value={field.value}
              onChange={field.onChange}
            />
            {fieldState.error ? <Text variant="caption" color={colors.urgent}>{fieldState.error.message}</Text> : null}
          </>
        )}
      />
    </FormScreen>
  );
}
