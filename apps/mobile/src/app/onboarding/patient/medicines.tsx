import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { FormScreen } from '@/components/layout/form-screen';
import { LoadingScreen } from '@/components/layout/loading-screen';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { ToggleCard } from '@/components/ui/toggle-card';
import { ItemCard, savedInEnglish } from '@/features/onboarding/list-parts';
import { usePatientOnboarding, usePatientStep, type PatientOnboarding } from '@/features/onboarding/patient-steps';
import { api, type Schemas } from '@/lib/api/client';
import en from '@/lib/i18n/locales/en/onboarding';

type Medicine = Schemas['MedicineIn'];

export default function Medicines() {
  const { data } = usePatientOnboarding();
  if (!data) return <LoadingScreen />;
  return <MedicinesForm data={data} />;
}

function MedicinesForm({ data }: { data: PatientOnboarding }) {
  const { t } = useTranslation(['onboarding', 'common']);
  const { run, busy, error, setError, progress, editing } = usePatientStep('medicines');
  const howOften = savedInEnglish(en.frequency, (k) => t(`frequency.${k}`));
  const [none, setNone] = useState(data.no_current_medicines);
  const [items, setItems] = useState<Medicine[]>(data.medicines);
  const [name, setName] = useState('');
  const [dose, setDose] = useState('');
  const [frequency, setFrequency] = useState<string | null>(null);

  const add = () => {
    if (!name.trim()) return;
    setItems((xs) => [...xs, { name: name.trim(), dose: dose.trim() || null, frequency }]);
    setName('');
    setDose('');
    setFrequency(null);
    setError(null);
  };

  const submit = () => {
    if (!none && items.length === 0) {
      setError(name.trim() ? t('medicines.tapAdd') : t('medicines.needOne'));
      return;
    }
    return run(() =>
      api.PUT('/patient/onboarding/medicines', {
        body: none ? { no_current_medicines: true, medicines: [] } : { no_current_medicines: false, medicines: items },
      }),
    );
  };

  return (
    <FormScreen
      testID="onboarding-medicines"
      title={t('medicines.title')}
      subtitle={t('medicines.subtitle')}
      step={progress}
      editing={editing}
      primary={{ title: t('common:continue'), onPress: submit, loading: busy }}
      error={error}
    >
      <ToggleCard testID="medicines-none" title={t('medicines.none')} value={none} onChange={(v) => { setNone(v); setError(null); }} />

      {!none ? (
        <>
          <Card radius={24} style={{ gap: 14 }}>
            <Text variant="subheading">{t('medicines.addTitle')}</Text>
            <TextField label={t('medicines.name')} placeholder={t('medicines.namePlaceholder')} value={name} onChangeText={setName} autoCapitalize="words" />
            <TextField label={t('medicines.dose')} placeholder={t('medicines.dosePlaceholder')} value={dose} onChangeText={setDose} />
            <ChoiceChips
              label={t('medicines.howOften')}
              choices={howOften.keys.map((k) => ({ value: howOften.value(k), label: t(`frequency.${k}`) }))}
              value={frequency}
              onChange={setFrequency}
            />
            <Button title={t('medicines.add')} variant="secondary" size="md" onPress={add} disabled={!name.trim()} />
          </Card>

          {items.length ? (
            <View style={{ gap: 10 }}>
              {items.map((m, i) => (
                <ItemCard
                  key={`${m.name}-${i}`}
                  title={m.name}
                  subtitle={[m.dose, m.frequency && howOften.labelOf(m.frequency)].filter(Boolean).join(', ') || undefined}
                  onRemove={() => setItems((xs) => xs.filter((x) => x !== m))}
                />
              ))}
            </View>
          ) : null}
        </>
      ) : null}
    </FormScreen>
  );
}
