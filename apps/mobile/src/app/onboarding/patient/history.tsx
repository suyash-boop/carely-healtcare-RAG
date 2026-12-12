import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { FormScreen } from '@/components/layout/form-screen';
import { LoadingScreen } from '@/components/layout/loading-screen';
import { AddField, ItemCard, MiniSegment, Suggestions, savedInEnglish } from '@/features/onboarding/list-parts';
import { usePatientOnboarding, usePatientStep } from '@/features/onboarding/patient-steps';
import { api, type Schemas } from '@/lib/api/client';
import en from '@/lib/i18n/locales/en/onboarding';

type Condition = Schemas['ConditionIn'];

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export default function History() {
  const { data } = usePatientOnboarding();
  if (!data) return <LoadingScreen />;
  return <HistoryForm initial={data.conditions} />;
}

function HistoryForm({ initial }: { initial: Condition[] }) {
  const { t } = useTranslation(['onboarding', 'common']);
  const { run, skip, busy, error, progress, editing } = usePatientStep('history');
  const [items, setItems] = useState<Condition[]>(initial);
  const common = savedInEnglish(en.conditions, (k) => t(`conditions.${k}`));

  const conditions = items.filter((c) => c.kind !== 'surgery');
  const surgeries = items.filter((c) => c.kind === 'surgery');

  const add = (name: string, kind: Condition['kind'] = 'condition') =>
    setItems((xs) => (xs.some((x) => same(x.name, name) && x.kind === kind) ? xs : [...xs, { name, status: kind === 'surgery' ? 'past' : 'current', kind }]));
  const remove = (c: Condition) => setItems((xs) => xs.filter((x) => x !== c));
  const update = (c: Condition, patch: Partial<Condition>) => setItems((xs) => xs.map((x) => (x === c ? { ...x, ...patch } : x)));

  const submit = () => run(() => api.PUT('/patient/onboarding/history', { body: { conditions: items } }));

  return (
    <FormScreen
      testID="onboarding-history"
      title={t('history.title')}
      subtitle={t('history.subtitle')}
      step={progress}
      editing={editing}
      primary={{ title: items.length ? t('common:continue') : t('history.noneOfThese'), onPress: submit, loading: busy }}
      secondary={{ title: t('skipForNow'), onPress: skip }}
      error={error}
    >
      <Suggestions
        title={t('history.common')}
        items={common.keys.map(common.value)}
        labelOf={common.labelOf}
        isAdded={(name) => conditions.some((c) => same(c.name, name))}
        onToggle={(name) => {
          const existing = conditions.find((c) => same(c.name, name));
          if (existing) remove(existing);
          else add(name);
        }}
      />
      <AddField label={t('somethingElse')} placeholder={t('history.placeholder')} onAdd={(n) => add(n)} />

      {conditions.length ? (
        <View style={{ gap: 10 }}>
          {conditions.map((c) => {
            const name = common.labelOf(c.name);
            return (
              <ItemCard key={`${c.kind}-${c.name}`} title={name} onRemove={() => remove(c)}>
                <MiniSegment
                  label={t('history.statusOf', { name })}
                  options={[
                    { value: 'current', label: t('history.haveNow') },
                    { value: 'past', label: t('history.inPast') },
                  ]}
                  value={c.status ?? 'current'}
                  onChange={(status) => update(c, { status })}
                />
              </ItemCard>
            );
          })}
        </View>
      ) : null}

      <AddField label={t('history.pastOperations')} placeholder={t('history.operationPlaceholder')} onAdd={(n) => add(n, 'surgery')} />
      {surgeries.length ? (
        <View style={{ gap: 10 }}>
          {surgeries.map((c) => (
            <ItemCard key={`${c.kind}-${c.name}`} title={c.name} subtitle={t('history.operation')} onRemove={() => remove(c)} />
          ))}
        </View>
      ) : null}
    </FormScreen>
  );
}
