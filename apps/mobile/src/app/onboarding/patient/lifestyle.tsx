import { useState } from 'react';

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
  const { run, skip, busy, error, progress } = usePatientStep('lifestyle');
  const [answers, setAnswers] = useState<Lifestyle>({
    smoking: data.smoking as Lifestyle['smoking'],
    alcohol: data.alcohol as Lifestyle['alcohol'],
    activity: data.activity as Lifestyle['activity'],
  });

  return (
    <FormScreen
      title="Your everyday habits"
      subtitle="These help your care team give advice that fits your life. There are no wrong answers."
      step={progress}
      primary={{ title: 'Continue', onPress: () => run(() => api.PUT('/patient/onboarding/lifestyle', { body: answers })), loading: busy }}
      secondary={{ title: 'Skip for now', onPress: skip }}
      error={error}
    >
      <ChoiceChips
        label="Do you smoke?"
        choices={[
          { value: 'never', label: 'Never' },
          { value: 'former', label: 'I used to' },
          { value: 'current', label: 'Yes' },
        ]}
        value={answers.smoking}
        onChange={(smoking) => setAnswers((a) => ({ ...a, smoking }))}
      />
      <ChoiceChips
        label="Do you drink alcohol?"
        choices={[
          { value: 'none', label: 'No' },
          { value: 'occasional', label: 'Sometimes' },
          { value: 'regular', label: 'Regularly' },
        ]}
        value={answers.alcohol}
        onChange={(alcohol) => setAnswers((a) => ({ ...a, alcohol }))}
      />
      <ChoiceChips
        label="How active are you?"
        choices={[
          { value: 'low', label: 'Mostly sitting' },
          { value: 'moderate', label: 'Some walking or exercise' },
          { value: 'high', label: 'Very active' },
        ]}
        value={answers.activity}
        onChange={(activity) => setAnswers((a) => ({ ...a, activity }))}
      />
    </FormScreen>
  );
}
