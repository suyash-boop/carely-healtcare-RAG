import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { Button } from '@/components/ui/button';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { ErrorNote } from '@/features/visits/components';
import { colors } from '@/theme/tokens';

import { useAddReading, type ReadingIn } from './api';

export type LoggableKind = 'heart_rate' | 'sleep' | 'blood_sugar';

type SugarContext = 'fasting' | 'after_meal' | 'random';

const digits = (s: string) => s.replace(/[^0-9]/g, '').slice(0, 3);

/** A small sheet for one reading. Opened from the home screen's metric tiles. */
export function ReadingSheet({ kind, onClose }: { kind: LoggableKind | null; onClose: () => void }) {
  const { t } = useTranslation('home');
  return (
    <Sheet visible={kind !== null} onClose={onClose} title={kind ? t(`reading.title.${kind}`) : undefined}>
      {/* Keyed so each opening starts with empty fields. */}
      {kind ? <ReadingForm key={kind} kind={kind} onDone={onClose} /> : null}
    </Sheet>
  );
}

function ReadingForm({ kind, onDone }: { kind: LoggableKind; onDone: () => void }) {
  const [first, setFirst] = useState('');
  const [second, setSecond] = useState('');
  const [context, setContext] = useState<SugarContext>('fasting');
  const add = useAddReading();
  const { t } = useTranslation('home');

  const body = (): ReadingIn | null => {
    const a = Number(first);
    if (kind === 'sleep') {
      const minutes = a * 60 + Number(second || 0);
      return first || second ? { kind, value: minutes } : null;
    }
    if (!first) return null;
    return kind === 'blood_sugar' ? { kind, value: a, context } : { kind, value: a };
  };

  const save = () => {
    const b = body();
    if (b) add.mutate(b, { onSuccess: onDone });
  };

  return (
    <View style={{ gap: 14 }}>
      {kind === 'sleep' ? (
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <TextField
              label={t('reading.hours')}
              value={first}
              onChangeText={(t) => setFirst(digits(t).slice(0, 2))}
              keyboardType="number-pad"
              placeholder="7"
              autoFocus
              trailing={<Text variant="label" color={colors.muted}>h</Text>}
            />
          </View>
          <View style={{ flex: 1 }}>
            <TextField
              label={t('reading.minutes')}
              value={second}
              onChangeText={(t) => setSecond(digits(t).slice(0, 2))}
              keyboardType="number-pad"
              placeholder="30"
              trailing={<Text variant="label" color={colors.muted}>m</Text>}
            />
          </View>
        </View>
      ) : (
        <TextField
          label={kind === 'heart_rate' ? t('reading.beatsPerMinute') : t('reading.bloodSugar')}
          value={first}
          onChangeText={(t) => setFirst(digits(t))}
          keyboardType="number-pad"
          placeholder={kind === 'heart_rate' ? '72' : '110'}
          autoFocus
          trailing={
            <Text variant="label" color={colors.muted}>
              {kind === 'heart_rate' ? 'bpm' : 'mg/dL'}
            </Text>
          }
        />
      )}
      {kind === 'blood_sugar' ? (
        <ChoiceChips
          label={t('reading.when')}
          value={context}
          onChange={setContext}
          choices={[
            { value: 'fasting', label: t('reading.fasting') },
            { value: 'after_meal', label: t('reading.afterMeal') },
            { value: 'random', label: t('reading.anyTime') },
          ]}
        />
      ) : null}
      <ErrorNote message={add.error?.message} />
      <Button title={t('reading.save')} fullWidth onPress={save} disabled={!body()} loading={add.isPending} />
    </View>
  );
}
