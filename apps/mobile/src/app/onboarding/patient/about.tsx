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
import { useAuth } from '@/features/auth/use-auth';
import { formatDateInput, isoToDisplay, parseDob } from '@/features/onboarding/date';
import { usePatientOnboarding, usePatientStep } from '@/features/onboarding/patient-steps';
import { api } from '@/lib/api/client';
import { useLanguage } from '@/lib/i18n/language';
import { colors } from '@/theme/tokens';

const SEX = ['female', 'male', 'other', 'undisclosed'] as const;

/** Each language in its own script, so they read the same whatever the app's language. */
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

type Form = {
  first_name: string;
  last_name: string;
  dob: string;
  sex: (typeof SEX)[number];
  preferred_language: string;
};

export default function About() {
  const { data } = usePatientOnboarding();
  const { signOut } = useAuth();
  const { t } = useTranslation(['onboarding', 'common']);
  const { run, busy, error, progress, editing } = usePatientStep('about');
  const schema = useMemo(
    () =>
      z.object({
        first_name: z.string().trim().min(1, t('about.firstNameMissing')).max(60),
        last_name: z.string().trim().min(1, t('about.lastNameMissing')).max(60),
        dob: z.string().refine((v) => parseDob(v) !== null, t('about.dobInvalid')),
        sex: z.enum(SEX, { message: t('about.chooseOne') }),
        preferred_language: z.string().min(2),
      }),
    [t],
  );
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
    run(async () => {
      const result = await api.PUT('/patient/onboarding/about', {
        body: {
          first_name: f.first_name,
          last_name: f.last_name,
          date_of_birth: parseDob(f.dob)!,
          sex: f.sex,
          preferred_language: f.preferred_language,
        },
      });
      // Someone who never picked an app language and wants their assistant in Hindi
      // most likely wants the whole app in Hindi too.
      const language = useLanguage.getState();
      if (result.data && f.preferred_language === 'hi' && language.choice === null) language.choose('hi');
      return result;
    }),
  );

  return (
    <FormScreen
      testID="onboarding-about"
      title={t('about.title')}
      subtitle={t('about.subtitle')}
      step={progress}
      editing={editing}
      primary={{ title: t('common:continue'), onPress: submit, loading: busy }}
      secondary={{ title: t('signOut'), onPress: signOut }}
      error={error}
      showBack={false}
    >
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Controller
            control={control}
            name="first_name"
            render={({ field, fieldState }) => (
              <TextField testID="about-first-name" label={t('about.firstName')} autoComplete="given-name" textContentType="givenName" value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} />
            )}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Controller
            control={control}
            name="last_name"
            render={({ field, fieldState }) => (
              <TextField testID="about-last-name" label={t('about.lastName')} autoComplete="family-name" textContentType="familyName" value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} />
            )}
          />
        </View>
      </View>

      <Controller
        control={control}
        name="dob"
        render={({ field, fieldState }) => (
          <TextField
            label={t('about.dob')}
            testID="about-dob"
            placeholder={t('about.dobPlaceholder')}
            keyboardType="number-pad"
            autoComplete="birthdate-full"
            value={field.value}
            onChangeText={(text) => field.onChange(formatDateInput(text))}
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
            <ChoiceChips testID="about-sex" label={t('about.sex')} choices={SEX.map((value) => ({ value, label: t(`sex.${value}`) }))} value={field.value} onChange={field.onChange} />
            {fieldState.error ? <Text variant="caption" color={colors.urgent}>{fieldState.error.message}</Text> : null}
          </View>
        )}
      />

      <Controller
        control={control}
        name="preferred_language"
        render={({ field }) => (
          <ChoiceChips testID="about-language" label={t('about.language')} choices={LANGUAGES} value={field.value} onChange={field.onChange} />
        )}
      />
    </FormScreen>
  );
}
