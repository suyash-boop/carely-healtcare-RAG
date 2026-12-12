import { zodResolver } from '@hookform/resolvers/zod';
import { useMemo } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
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

const number = (min: number, max: number, missing: string, outOfRange: string) =>
  z
    .string()
    .trim()
    .refine((v) => v !== '' && !Number.isNaN(Number(v)), missing)
    .refine((v) => Number(v) >= min && Number(v) <= max, outOfRange);

type Form = { height_cm: string; weight_kg: string; blood_group: string };

function Unit({ children }: { children: string }) {
  return <Text variant="bodyMedium" color={colors.subtle}>{children}</Text>;
}

export default function Body() {
  const { data } = usePatientOnboarding();
  const { t } = useTranslation(['onboarding', 'common']);
  const { run, busy, error, progress, editing } = usePatientStep('body');
  const schema = useMemo(
    () =>
      z.object({
        height_cm: number(30, 250, t('body.enterHeight'), t('body.heightRange', { min: 30, max: 250 })),
        weight_kg: number(2, 300, t('body.enterWeight'), t('body.weightRange', { min: 2, max: 300 })),
        blood_group: z.string(),
      }),
    [t],
  );
  const blood = [...GROUPS.map((g) => ({ value: g as string, label: g as string })), { value: 'unknown', label: t('body.notSure') }];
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
      testID="onboarding-body"
      title={t('body.title')}
      subtitle={t('body.subtitle')}
      step={progress}
      editing={editing}
      primary={{ title: t('common:continue'), onPress: submit, loading: busy }}
      error={error}
    >
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Controller
            control={control}
            name="height_cm"
            render={({ field, fieldState }) => (
              <TextField testID="body-height" label={t('body.height')} placeholder="170" keyboardType="decimal-pad" trailing={<Unit>{t('body.cm')}</Unit>} value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} />
            )}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Controller
            control={control}
            name="weight_kg"
            render={({ field, fieldState }) => (
              <TextField testID="body-weight" label={t('body.weight')} placeholder="70" keyboardType="decimal-pad" trailing={<Unit>{t('body.kg')}</Unit>} value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} />
            )}
          />
        </View>
      </View>

      <Controller
        control={control}
        name="blood_group"
        render={({ field }) => (
          <ChoiceChips label={t('body.bloodGroup')} choices={blood} value={field.value} onChange={field.onChange} />
        )}
      />
    </FormScreen>
  );
}
