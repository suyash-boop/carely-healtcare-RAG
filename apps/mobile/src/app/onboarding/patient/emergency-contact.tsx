import { zodResolver } from '@hookform/resolvers/zod';
import { useMemo } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';

import { FormScreen } from '@/components/layout/form-screen';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { savedInEnglish } from '@/features/onboarding/list-parts';
import { usePatientOnboarding, usePatientStep } from '@/features/onboarding/patient-steps';
import { api } from '@/lib/api/client';
import en from '@/lib/i18n/locales/en/onboarding';
import { colors } from '@/theme/tokens';

type Form = { name: string; relationship: string; phone: string };

export default function EmergencyContact() {
  const { t } = useTranslation(['onboarding', 'common']);
  const { data } = usePatientOnboarding();
  const { run, skip, busy, error, progress, editing } = usePatientStep('emergency_contact');
  // The relationship is saved in English; the chips show it in the screen's language.
  const relationships = savedInEnglish(en.relationships, (k) => t(`relationships.${k}`));
  const schema = useMemo(
    () =>
      z.object({
        name: z.string().trim().min(1, t('emergency.nameMissing')).max(120),
        relationship: z.string().min(1, t('emergency.relationshipMissing')),
        phone: z
          .string()
          .trim()
          .regex(/^\+?[0-9 ()-]{7,20}$/, t('emergency.phoneInvalid')),
      }),
    [t],
  );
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
      testID="onboarding-emergency-contact"
      title={t('emergency.title')}
      subtitle={t('emergency.subtitle')}
      step={progress}
      editing={editing}
      primary={{ title: t('common:continue'), onPress: submit, loading: busy }}
      secondary={{ title: t('skipForNow'), onPress: skip }}
      error={error}
    >
      <Controller
        control={control}
        name="name"
        render={({ field, fieldState }) => (
          <TextField label={t('emergency.name')} autoCapitalize="words" value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} />
        )}
      />
      <Controller
        control={control}
        name="relationship"
        render={({ field, fieldState }) => (
          <>
            <ChoiceChips
              label={t('emergency.relationship')}
              choices={relationships.keys.map((k) => ({ value: relationships.value(k), label: t(`relationships.${k}`) }))}
              value={field.value}
              onChange={field.onChange}
            />
            {fieldState.error ? <Text variant="caption" color={colors.urgent}>{fieldState.error.message}</Text> : null}
          </>
        )}
      />
      <Controller
        control={control}
        name="phone"
        render={({ field, fieldState }) => (
          <TextField label={t('emergency.phone')} placeholder={t('emergency.phonePlaceholder')} keyboardType="phone-pad" textContentType="telephoneNumber" autoComplete="tel" value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} />
        )}
      />
    </FormScreen>
  );
}
