import { zodResolver } from '@hookform/resolvers/zod';
import { Controller, useForm } from 'react-hook-form';
import { View } from 'react-native';
import { z } from 'zod';

import { FormScreen } from '@/components/layout/form-screen';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { usePatientOnboarding, usePatientStep } from '@/features/onboarding/patient-steps';
import { api } from '@/lib/api/client';
import { colors } from '@/theme/tokens';

const GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;
const BLOOD = [...GROUPS.map((g) => ({ value: g, label: g })), { value: 'unknown', label: 'Not sure' }];

const number = (min: number, max: number, what: string) =>
  z
    .string()
    .trim()
    .refine((v) => v !== '' && !Number.isNaN(Number(v)), `Enter your ${what}.`)
    .refine((v) => Number(v) >= min && Number(v) <= max, `Enter a ${what} between ${min} and ${max}.`);

const schema = z.object({
  height_cm: number(30, 250, 'height'),
  weight_kg: number(2, 300, 'weight'),
  blood_group: z.string(),
});
type Form = z.infer<typeof schema>;

function Unit({ children }: { children: string }) {
  return <Text variant="bodyMedium" color={colors.subtle}>{children}</Text>;
}

export default function Body() {
  const { data } = usePatientOnboarding();
  const { run, busy, error, progress } = usePatientStep('body');
  const { control, handleSubmit } = useForm<Form>({
    resolver: zodResolver(schema),
    values: {
      height_cm: data?.height_cm ? String(data.height_cm) : '',
      weight_kg: data?.weight_kg ? String(data.weight_kg) : '',
      blood_group: data?.blood_group ?? 'unknown',
    },
  });

  const submit = handleSubmit((f) =>
    run(() =>
      api.PUT('/patient/onboarding/body', {
        body: {
          height_cm: Number(f.height_cm),
          weight_kg: Number(f.weight_kg),
          blood_group: f.blood_group === 'unknown' ? null : (f.blood_group as (typeof GROUPS)[number]),
        },
      }),
    ),
  );

  return (
    <FormScreen
      title="A few measurements"
      subtitle="Doses and health advice often depend on your height and weight."
      step={progress}
      primary={{ title: 'Continue', onPress: submit, loading: busy }}
      error={error}
    >
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Controller
            control={control}
            name="height_cm"
            render={({ field, fieldState }) => (
              <TextField label="Height" placeholder="170" keyboardType="decimal-pad" trailing={<Unit>cm</Unit>} value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} />
            )}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Controller
            control={control}
            name="weight_kg"
            render={({ field, fieldState }) => (
              <TextField label="Weight" placeholder="70" keyboardType="decimal-pad" trailing={<Unit>kg</Unit>} value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} />
            )}
          />
        </View>
      </View>

      <Controller
        control={control}
        name="blood_group"
        render={({ field }) => (
          <ChoiceChips label="Blood group" choices={BLOOD} value={field.value} onChange={field.onChange} />
        )}
      />
    </FormScreen>
  );
}
