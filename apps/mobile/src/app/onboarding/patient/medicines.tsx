import { useState } from 'react';
import { View } from 'react-native';

import { FormScreen } from '@/components/layout/form-screen';
import { LoadingScreen } from '@/components/layout/loading-screen';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { ToggleCard } from '@/components/ui/toggle-card';
import { ItemCard } from '@/features/onboarding/list-parts';
import { usePatientOnboarding, usePatientStep, type PatientOnboarding } from '@/features/onboarding/patient-steps';
import { api, type Schemas } from '@/lib/api/client';

type Medicine = Schemas['MedicineIn'];

const HOW_OFTEN = ['Once a day', 'Twice a day', 'Three times a day', 'When needed'].map((v) => ({ value: v, label: v }));

export default function Medicines() {
  const { data } = usePatientOnboarding();
  if (!data) return <LoadingScreen />;
  return <MedicinesForm data={data} />;
}

function MedicinesForm({ data }: { data: PatientOnboarding }) {
  const { run, busy, error, setError, progress } = usePatientStep('medicines');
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
      setError(name.trim() ? 'Tap "Add medicine" to add it to your list.' : "Add your medicines, or switch on 'I don't take any medicines'.");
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
      title="Medicines you take"
      subtitle="Include tablets, inhalers, injections and supplements you take regularly."
      step={progress}
      primary={{ title: 'Continue', onPress: submit, loading: busy }}
      error={error}
    >
      <ToggleCard title="I don't take any medicines" value={none} onChange={(v) => { setNone(v); setError(null); }} />

      {!none ? (
        <>
          <Card radius={24} style={{ gap: 14 }}>
            <Text variant="subheading">Add a medicine</Text>
            <TextField label="Name" placeholder="e.g. Metformin" value={name} onChangeText={setName} autoCapitalize="words" />
            <TextField label="Dose (optional)" placeholder="e.g. 500 mg" value={dose} onChangeText={setDose} />
            <ChoiceChips label="How often (optional)" choices={HOW_OFTEN} value={frequency} onChange={setFrequency} />
            <Button title="Add medicine" variant="secondary" size="md" onPress={add} disabled={!name.trim()} />
          </Card>

          {items.length ? (
            <View style={{ gap: 10 }}>
              {items.map((m, i) => (
                <ItemCard
                  key={`${m.name}-${i}`}
                  title={m.name}
                  subtitle={[m.dose, m.frequency].filter(Boolean).join(', ') || undefined}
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
