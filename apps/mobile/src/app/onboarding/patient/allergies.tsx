import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { FormScreen } from '@/components/layout/form-screen';
import { LoadingScreen } from '@/components/layout/loading-screen';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { TextField } from '@/components/ui/text-field';
import { ToggleCard } from '@/components/ui/toggle-card';
import { AddField, ItemCard, MiniSegment, Suggestions, savedInEnglish } from '@/features/onboarding/list-parts';
import { usePatientOnboarding, usePatientStep, type PatientOnboarding } from '@/features/onboarding/patient-steps';
import { api, type Schemas } from '@/lib/api/client';
import en from '@/lib/i18n/locales/en/onboarding';

type Allergy = Schemas['AllergyIn'];
type Category = Allergy['category'];
type Allergen = keyof typeof en.allergens;

const GROUPS: { title: 'groupMedicines' | 'groupFoods' | 'groupOther'; category: Category; items: Allergen[] }[] = [
  { title: 'groupMedicines', category: 'medicine', items: ['penicillin', 'sulfa', 'aspirin', 'ibuprofen', 'codeine'] },
  { title: 'groupFoods', category: 'food', items: ['peanuts', 'treeNuts', 'shellfish', 'eggs', 'milk', 'wheat'] },
  { title: 'groupOther', category: 'environment', items: ['dust', 'pollen', 'latex', 'insectStings'] },
];

const CATEGORIES: Category[] = ['medicine', 'food', 'environment', 'other'];
const SEVERITIES: Allergy['severity'][] = ['mild', 'moderate', 'severe', 'anaphylaxis'];

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export default function Allergies() {
  const { data } = usePatientOnboarding();
  if (!data) return <LoadingScreen />;
  return <AllergiesForm data={data} />;
}

function AllergiesForm({ data }: { data: PatientOnboarding }) {
  const { t } = useTranslation(['onboarding', 'common']);
  const { run, busy, error, setError, progress, editing } = usePatientStep('allergies');
  const [none, setNone] = useState(data.no_known_allergies);
  const [items, setItems] = useState<Allergy[]>(data.allergies);
  const [customCategory, setCustomCategory] = useState<Category>('medicine');
  const allergen = savedInEnglish(en.allergens, (k) => t(`allergens.${k}`));
  const severities = SEVERITIES.map((value) => ({ value, label: t(`severity.${value}`) }));

  const add = (substance: string, category: Category) => {
    setError(null);
    setItems((xs) => (xs.some((x) => same(x.substance, substance)) ? xs : [...xs, { substance, category, severity: 'moderate', reaction: null }]));
  };
  const remove = (a: Allergy) => setItems((xs) => xs.filter((x) => x !== a));
  const update = (a: Allergy, patch: Partial<Allergy>) => setItems((xs) => xs.map((x) => (x === a ? { ...x, ...patch } : x)));

  const submit = () => {
    if (!none && items.length === 0) {
      setError(t('allergies.needOne'));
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
      testID="onboarding-allergies"
      title={t('allergies.title')}
      subtitle={t('allergies.subtitle')}
      step={progress}
      editing={editing}
      primary={{ title: t('common:continue'), onPress: submit, loading: busy }}
      error={error}
    >
      <ToggleCard
        testID="allergies-none"
        title={t('allergies.none')}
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
              title={t(`allergies.${g.title}`)}
              items={g.items.map(allergen.value)}
              labelOf={allergen.labelOf}
              isAdded={(s) => items.some((a) => same(a.substance, s))}
              onToggle={(s) => {
                const existing = items.find((a) => same(a.substance, s));
                if (existing) remove(existing);
                else add(s, g.category);
              }}
            />
          ))}

          <View style={{ gap: 10 }}>
            <AddField label={t('somethingElse')} placeholder={t('allergies.placeholder')} onAdd={(s) => add(s, customCategory)} />
            <ChoiceChips
              accessibilityLabel={t('allergies.typeLabel')}
              choices={CATEGORIES.map((value) => ({ value, label: t(`allergyCategory.${value}`) }))}
              value={customCategory}
              onChange={setCustomCategory}
            />
          </View>

          {items.length ? (
            <View style={{ gap: 10 }}>
              {items.map((a) => {
                const name = allergen.labelOf(a.substance);
                return (
                  <ItemCard key={a.substance} title={name} subtitle={t(`allergyCategory.${a.category}`)} onRemove={() => remove(a)}>
                    <MiniSegment label={t('allergies.severityOf', { name })} options={severities} value={a.severity} onChange={(severity) => update(a, { severity })} />
                    <TextField
                      label={t('allergies.whatHappens')}
                      placeholder={t('allergies.reactionPlaceholder')}
                      value={a.reaction ?? ''}
                      onChangeText={(reaction) => update(a, { reaction: reaction || null })}
                    />
                  </ItemCard>
                );
              })}
            </View>
          ) : null}
        </>
      ) : null}
    </FormScreen>
  );
}
