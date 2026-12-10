import { zodResolver } from '@hookform/resolvers/zod';
import { useMemo, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { View } from 'react-native';
import { z } from 'zod';

import { Icon } from '@/components/icons/icon';
import { FormScreen } from '@/components/layout/form-screen';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { useDoctorOnboarding, useDoctorStep, useSpecialties } from '@/features/onboarding/doctor-steps';
import { api } from '@/lib/api/client';
import { colors } from '@/theme/tokens';

const schema = z.object({
  specialty: z.string().min(1, 'Choose your specialty.'),
  sub_specialty: z.string().trim().max(120),
  qualifications: z.string().trim().min(2, 'Enter your qualifications, e.g. MBBS, MD.').max(200),
  years_experience: z
    .string()
    .trim()
    .refine((v) => /^\d{1,2}$/.test(v) && Number(v) <= 70, 'Enter whole years, e.g. 8.'),
});
type Form = z.infer<typeof schema>;

export default function DoctorSpecialty() {
  const { data } = useDoctorOnboarding();
  const specialties = useSpecialties();
  const { run, busy, error, progress } = useDoctorStep('specialty');
  const [search, setSearch] = useState('');
  const { control, handleSubmit } = useForm<Form>({
    resolver: zodResolver(schema),
    values: {
      specialty: data?.specialty ?? '',
      sub_specialty: data?.sub_specialty ?? '',
      qualifications: data?.qualifications ?? '',
      years_experience: data?.years_experience != null ? String(data.years_experience) : '',
    },
  });
  const selected = useWatch({ control, name: 'specialty' });

  const choices = useMemo(() => {
    const all = specialties.data ?? [];
    const q = search.trim().toLowerCase();
    const filtered = q ? all.filter((s) => s.name.toLowerCase().includes(q)) : all;
    // Keep the chosen one visible while searching.
    const chosen = all.find((s) => s.id === selected);
    const list = chosen && !filtered.includes(chosen) ? [chosen, ...filtered] : filtered;
    return list.map((s) => ({ value: s.id, label: s.name }));
  }, [specialties.data, search, selected]);

  const submit = handleSubmit((f) =>
    run(() =>
      api.PUT('/doctor/onboarding/specialty', {
        body: {
          specialty: f.specialty,
          sub_specialty: f.sub_specialty || null,
          qualifications: f.qualifications,
          years_experience: Number(f.years_experience),
        },
      }),
    ),
  );

  return (
    <FormScreen
      title="Your specialty"
      subtitle="Patients and the booking assistant use this to find the right doctor."
      step={progress}
      primary={{ title: 'Continue', onPress: submit, loading: busy }}
      error={error}
    >
      <TextField
        label="Search specialties"
        placeholder="e.g. Cardiology"
        value={search}
        onChangeText={setSearch}
        leading={<Icon name="search" size={18} color={colors.subtle} />}
      />
      <Controller
        control={control}
        name="specialty"
        render={({ field, fieldState }) => (
          <View style={{ gap: 6 }}>
            <ChoiceChips accessibilityLabel="Specialty" choices={choices} value={field.value} onChange={field.onChange} />
            {choices.length === 0 ? <Text variant="caption">No specialty matches “{search}”.</Text> : null}
            {fieldState.error ? <Text variant="caption" color={colors.urgent}>{fieldState.error.message}</Text> : null}
          </View>
        )}
      />
      <Controller
        control={control}
        name="sub_specialty"
        render={({ field }) => (
          <TextField label="Sub-specialty (optional)" placeholder="e.g. Sports injuries" value={field.value} onChangeText={field.onChange} />
        )}
      />
      <Controller
        control={control}
        name="qualifications"
        render={({ field, fieldState }) => (
          <TextField label="Qualifications" placeholder="MBBS, MS (Orthopaedics)" value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} />
        )}
      />
      <Controller
        control={control}
        name="years_experience"
        render={({ field, fieldState }) => (
          <TextField label="Years in practice" placeholder="8" keyboardType="number-pad" value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} />
        )}
      />
    </FormScreen>
  );
}
