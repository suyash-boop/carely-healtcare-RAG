import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { FormScreen } from '@/components/layout/form-screen';
import { LoadingScreen } from '@/components/layout/loading-screen';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { usePatientOnboarding, usePatientStep, type PatientOnboarding } from '@/features/onboarding/patient-steps';
import { api, type Schemas } from '@/lib/api/client';

type Lifestyle = Schemas['LifestyleIn'];

export default function LifestyleStep() {
  const { data } = usePatientOnboarding();
  if (!data) return <LoadingScreen />;
  return <LifestyleForm data={data} />;
}

function LifestyleForm({ data }: { data: PatientOnboarding }) {
  const { t } = useTranslation(['onboarding', 'common']);
  const { run, skip, busy, error, progress, editing } = usePatientStep('lifestyle');
  const [answers, setAnswers] = useState<Lifestyle>({
    smoking: data.smoking as Lifestyle['smoking'],
    alcohol: data.alcohol as Lifestyle['alcohol'],
    activity: data.activity as Lifestyle['activity'],
  });

  return (
    <FormScreen
      testID="onboarding-lifestyle"
      title={t('lifestyle.title')}
      subtitle={t('lifestyle.subtitle')}
      step={progress}
      editing={editing}
      primary={{ title: t('common:continue'), onPress: () => run(() => api.PUT('/patient/onboarding/lifestyle', { body: answers })), loading: busy }}
      secondary={{ title: t('skipForNow'), onPress: skip }}
      error={error}
    >
      <ChoiceChips
        label={t('lifestyle.smoke')}
        choices={[
          { value: 'never', label: t('lifestyle.smokeNever') },
          { value: 'former', label: t('lifestyle.smokeFormer') },
          { value: 'current', label: t('lifestyle.smokeCurrent') },
        ]}
        value={answers.smoking}
        onChange={(smoking) => setAnswers((a) => ({ ...a, smoking }))}
      />
      <ChoiceChips
        label={t('lifestyle.drink')}
        choices={[
          { value: 'none', label: t('lifestyle.drinkNone') },
          { value: 'occasional', label: t('lifestyle.drinkOccasional') },
          { value: 'regular', label: t('lifestyle.drinkRegular') },
        ]}
        value={answers.alcohol}
        onChange={(alcohol) => setAnswers((a) => ({ ...a, alcohol }))}
      />
      <ChoiceChips
        label={t('lifestyle.active')}
        choices={[
          { value: 'low', label: t('lifestyle.activeLow') },
          { value: 'moderate', label: t('lifestyle.activeModerate') },
          { value: 'high', label: t('lifestyle.activeHigh') },
        ]}
        value={answers.activity}
        onChange={(activity) => setAnswers((a) => ({ ...a, activity }))}
      />
    </FormScreen>
  );
}
