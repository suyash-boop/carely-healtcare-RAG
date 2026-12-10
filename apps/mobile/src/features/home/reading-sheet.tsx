import { useState } from 'react';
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

const TITLES: Record<LoggableKind, string> = {
  heart_rate: 'Log heart rate',
  sleep: 'Log last night’s sleep',
  blood_sugar: 'Log blood sugar',
};

type SugarContext = 'fasting' | 'after_meal' | 'random';

const digits = (s: string) => s.replace(/[^0-9]/g, '').slice(0, 3);

/** A small sheet for one reading. Opened from the home screen's metric tiles. */
export function ReadingSheet({ kind, onClose }: { kind: LoggableKind | null; onClose: () => void }) {
  return (
    <Sheet visible={kind !== null} onClose={onClose} title={kind ? TITLES[kind] : undefined}>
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
              label="Hours"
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
              label="Minutes"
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
          label={kind === 'heart_rate' ? 'Beats per minute' : 'Blood sugar'}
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
          label="When"
          value={context}
          onChange={setContext}
          choices={[
            { value: 'fasting', label: 'Fasting' },
            { value: 'after_meal', label: 'After a meal' },
            { value: 'random', label: 'Any time' },
          ]}
        />
      ) : null}
      <ErrorNote message={add.error?.message} />
      <Button title="Save reading" fullWidth onPress={save} disabled={!body()} loading={add.isPending} />
    </View>
  );
}
