import { useState } from 'react';
import { View } from 'react-native';

import { FormScreen } from '@/components/layout/form-screen';
import { LoadingScreen } from '@/components/layout/loading-screen';
import { AddField, ItemCard, MiniSegment, Suggestions } from '@/features/onboarding/list-parts';
import { usePatientOnboarding, usePatientStep } from '@/features/onboarding/patient-steps';
import { api, type Schemas } from '@/lib/api/client';

type Condition = Schemas['ConditionIn'];

const COMMON = [
  'Diabetes',
  'High blood pressure',
  'High cholesterol',
  'Asthma',
  'Thyroid problems',
  'Heart disease',
  'Kidney disease',
  'Arthritis',
  'Migraine',
  'Depression or anxiety',
];

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export default function History() {
  const { data } = usePatientOnboarding();
  if (!data) return <LoadingScreen />;
  return <HistoryForm initial={data.conditions} />;
}

function HistoryForm({ initial }: { initial: Condition[] }) {
  const { run, skip, busy, error, progress } = usePatientStep('history');
  const [items, setItems] = useState<Condition[]>(initial);

  const conditions = items.filter((c) => c.kind !== 'surgery');
  const surgeries = items.filter((c) => c.kind === 'surgery');

  const add = (name: string, kind: Condition['kind'] = 'condition') =>
    setItems((xs) => (xs.some((x) => same(x.name, name) && x.kind === kind) ? xs : [...xs, { name, status: kind === 'surgery' ? 'past' : 'current', kind }]));
  const remove = (c: Condition) => setItems((xs) => xs.filter((x) => x !== c));
  const update = (c: Condition, patch: Partial<Condition>) => setItems((xs) => xs.map((x) => (x === c ? { ...x, ...patch } : x)));

  const submit = () => run(() => api.PUT('/patient/onboarding/history', { body: { conditions: items } }));

  return (
    <FormScreen
      title="Your health history"
      subtitle="Long-term conditions and past operations. Add what you know; you can update it later."
      step={progress}
      primary={{ title: items.length ? 'Continue' : 'I have none of these', onPress: submit, loading: busy }}
      secondary={{ title: 'Skip for now', onPress: skip }}
      error={error}
    >
      <Suggestions
        title="Common conditions"
        items={COMMON}
        isAdded={(name) => conditions.some((c) => same(c.name, name))}
        onToggle={(name) => {
          const existing = conditions.find((c) => same(c.name, name));
          if (existing) remove(existing);
          else add(name);
        }}
      />
      <AddField label="Something else" placeholder="e.g. Psoriasis" onAdd={(n) => add(n)} />

      {conditions.length ? (
        <View style={{ gap: 10 }}>
          {conditions.map((c) => (
            <ItemCard key={`${c.kind}-${c.name}`} title={c.name} onRemove={() => remove(c)}>
              <MiniSegment
                label={`${c.name} status`}
                options={[
                  { value: 'current', label: 'I have it now' },
                  { value: 'past', label: 'In the past' },
                ]}
                value={c.status ?? 'current'}
                onChange={(status) => update(c, { status })}
              />
            </ItemCard>
          ))}
        </View>
      ) : null}

      <AddField label="Past operations" placeholder="e.g. Appendix removed, 2015" onAdd={(n) => add(n, 'surgery')} />
      {surgeries.length ? (
        <View style={{ gap: 10 }}>
          {surgeries.map((c) => (
            <ItemCard key={`${c.kind}-${c.name}`} title={c.name} subtitle="Operation" onRemove={() => remove(c)} />
          ))}
        </View>
      ) : null}
    </FormScreen>
  );
}
