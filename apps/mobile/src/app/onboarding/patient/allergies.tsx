import { useState } from 'react';
import { View } from 'react-native';

import { FormScreen } from '@/components/layout/form-screen';
import { LoadingScreen } from '@/components/layout/loading-screen';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { TextField } from '@/components/ui/text-field';
import { ToggleCard } from '@/components/ui/toggle-card';
import { AddField, ItemCard, MiniSegment, Suggestions } from '@/features/onboarding/list-parts';
import { usePatientOnboarding, usePatientStep, type PatientOnboarding } from '@/features/onboarding/patient-steps';
import { api, type Schemas } from '@/lib/api/client';

type Allergy = Schemas['AllergyIn'];
type Category = Allergy['category'];

const GROUPS: { title: string; category: Category; items: string[] }[] = [
  { title: 'Medicines', category: 'medicine', items: ['Penicillin', 'Sulfa drugs', 'Aspirin', 'Ibuprofen', 'Codeine'] },
  { title: 'Foods', category: 'food', items: ['Peanuts', 'Tree nuts', 'Shellfish', 'Eggs', 'Milk', 'Wheat'] },
  { title: 'Other', category: 'environment', items: ['Dust', 'Pollen', 'Latex', 'Insect stings'] },
];

const CATEGORY_LABEL: Record<Category, string> = {
  medicine: 'Medicine',
  food: 'Food',
  environment: 'Environment',
  other: 'Other',
};

const SEVERITY: { value: Allergy['severity']; label: string }[] = [
  { value: 'mild', label: 'Mild' },
  { value: 'moderate', label: 'Moderate' },
  { value: 'severe', label: 'Severe' },
  { value: 'anaphylaxis', label: 'Life-threatening' },
];

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export default function Allergies() {
  const { data } = usePatientOnboarding();
  if (!data) return <LoadingScreen />;
  return <AllergiesForm data={data} />;
}

function AllergiesForm({ data }: { data: PatientOnboarding }) {
  const { run, busy, error, setError, progress } = usePatientStep('allergies');
  const [none, setNone] = useState(data.no_known_allergies);
  const [items, setItems] = useState<Allergy[]>(data.allergies);
  const [customCategory, setCustomCategory] = useState<Category>('medicine');

  const add = (substance: string, category: Category) => {
    setError(null);
    setItems((xs) => (xs.some((x) => same(x.substance, substance)) ? xs : [...xs, { substance, category, severity: 'moderate', reaction: null }]));
  };
  const remove = (a: Allergy) => setItems((xs) => xs.filter((x) => x !== a));
  const update = (a: Allergy, patch: Partial<Allergy>) => setItems((xs) => xs.map((x) => (x === a ? { ...x, ...patch } : x)));

  const submit = () => {
    if (!none && items.length === 0) {
      setError("Add your allergies, or switch on 'I don't have any known allergies'.");
      return;
    }
    return run(() =>
      api.PUT('/patient/onboarding/allergies', {
        body: none ? { no_known_allergies: true, allergies: [] } : { no_known_allergies: false, allergies: items },
      }),
    );
  };

  return (
    <FormScreen
      title="Any allergies?"
      subtitle="Your care team and assistant check every medicine against this list."
      step={progress}
      primary={{ title: 'Continue', onPress: submit, loading: busy }}
      error={error}
    >
      <ToggleCard
        title="I don't have any known allergies"
        value={none}
        onChange={(v) => {
          setNone(v);
          setError(null);
        }}
      />

      {!none ? (
        <>
          {GROUPS.map((g) => (
            <Suggestions
              key={g.title}
              title={g.title}
              items={g.items}
              isAdded={(s) => items.some((a) => same(a.substance, s))}
              onToggle={(s) => {
                const existing = items.find((a) => same(a.substance, s));
                if (existing) remove(existing);
                else add(s, g.category);
              }}
            />
          ))}

          <View style={{ gap: 10 }}>
            <AddField label="Something else" placeholder="e.g. Contrast dye" onAdd={(s) => add(s, customCategory)} />
            <ChoiceChips
              accessibilityLabel="Type of the allergy you're adding"
              choices={[
                { value: 'medicine', label: 'Medicine' },
                { value: 'food', label: 'Food' },
                { value: 'environment', label: 'Environment' },
                { value: 'other', label: 'Other' },
              ]}
              value={customCategory}
              onChange={setCustomCategory}
            />
          </View>

          {items.length ? (
            <View style={{ gap: 10 }}>
              {items.map((a) => (
                <ItemCard key={a.substance} title={a.substance} subtitle={CATEGORY_LABEL[a.category]} onRemove={() => remove(a)}>
                  <MiniSegment label={`${a.substance} severity`} options={SEVERITY} value={a.severity} onChange={(severity) => update(a, { severity })} />
                  <TextField
                    label="What happens?"
                    placeholder="e.g. Rash, swelling, trouble breathing"
                    value={a.reaction ?? ''}
                    onChangeText={(reaction) => update(a, { reaction: reaction || null })}
                  />
                </ItemCard>
              ))}
            </View>
          ) : null}
        </>
      ) : null}
    </FormScreen>
  );
}
