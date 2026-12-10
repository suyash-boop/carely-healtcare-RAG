import { useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { Icon } from '@/components/icons/icon';
import { Button } from '@/components/ui/button';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { ErrorNote } from '@/features/visits/components';
import { colors } from '@/theme/tokens';

import { useLabTests, useOrderLabs, useRecordResult, useRecordVitals, type LabOrder, type LabTest, type VitalsIn } from './api';
import { rangeLabel } from './format';

const whole = (s: string, max = 3) => s.replace(/[^0-9]/g, '').slice(0, max);
const decimal = (s: string) => {
  const cleaned = s.replace(',', '.').replace(/[^0-9.]/g, '');
  const [a = '', ...rest] = cleaned.split('.');
  return rest.length ? `${a.slice(0, 4)}.${rest.join('').slice(0, 2)}` : a.slice(0, 5);
};

/* --- Vitals -------------------------------------------------------------------------------- */

export function VitalsSheet({ encounterId, visible, onClose }: { encounterId: string; visible: boolean; onClose: () => void }) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Record vitals">
      {visible ? <VitalsForm encounterId={encounterId} onDone={onClose} /> : null}
    </Sheet>
  );
}

function VitalsForm({ encounterId, onDone }: { encounterId: string; onDone: () => void }) {
  const [f, setF] = useState({ sys: '', dia: '', hr: '', temp: '', spo2: '', rr: '', wt: '' });
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }));
  const save = useRecordVitals(encounterId);
  const n = (s: string) => (s ? Number(s) : null);

  const body: VitalsIn = {
    systolic: n(f.sys),
    diastolic: n(f.dia),
    heart_rate: n(f.hr),
    temperature_c: n(f.temp),
    spo2: n(f.spo2),
    respiratory_rate: n(f.rr),
    weight_kg: n(f.wt),
  };
  const empty = Object.values(body).every((v) => v == null);
  const halfBp = (f.sys === '') !== (f.dia === '');

  return (
    <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 520 }} contentContainerStyle={{ gap: 12 }}>
      <Text variant="caption">Fill in what you measured. Everything is optional, but not all of it.</Text>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <TextField label="Systolic" placeholder="120" keyboardType="number-pad" value={f.sys} onChangeText={(v) => set('sys', whole(v))} />
        </View>
        <View style={{ flex: 1 }}>
          <TextField label="Diastolic" placeholder="80" keyboardType="number-pad" value={f.dia} onChangeText={(v) => set('dia', whole(v))} />
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <TextField label="Heart rate (bpm)" placeholder="72" keyboardType="number-pad" value={f.hr} onChangeText={(v) => set('hr', whole(v))} />
        </View>
        <View style={{ flex: 1 }}>
          <TextField label="Oxygen (%)" placeholder="98" keyboardType="number-pad" value={f.spo2} onChangeText={(v) => set('spo2', whole(v))} />
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <TextField label="Temperature (°C)" placeholder="36.8" keyboardType="decimal-pad" value={f.temp} onChangeText={(v) => set('temp', decimal(v))} />
        </View>
        <View style={{ flex: 1 }}>
          <TextField label="Breaths per min" placeholder="16" keyboardType="number-pad" value={f.rr} onChangeText={(v) => set('rr', whole(v, 2))} />
        </View>
      </View>
      <TextField label="Weight (kg)" placeholder="68" keyboardType="decimal-pad" value={f.wt} onChangeText={(v) => set('wt', decimal(v))} />
      <ErrorNote message={halfBp ? 'Enter both blood pressure numbers.' : save.error?.message} />
      <Button title="Save vitals" disabled={empty || halfBp} loading={save.isPending} onPress={() => save.mutate(body, { onSuccess: onDone })} />
    </ScrollView>
  );
}

/* --- Lab orders ---------------------------------------------------------------------------- */

export function LabOrderSheet({
  encounterId,
  visible,
  onClose,
  alreadyOrdered,
}: {
  encounterId: string;
  visible: boolean;
  onClose: () => void;
  alreadyOrdered: string[];
}) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Order tests">
      {visible ? <LabOrderForm encounterId={encounterId} onDone={onClose} alreadyOrdered={alreadyOrdered} /> : null}
    </Sheet>
  );
}

function LabOrderForm({ encounterId, onDone, alreadyOrdered }: { encounterId: string; onDone: () => void; alreadyOrdered: string[] }) {
  const tests = useLabTests();
  const order = useOrderLabs(encounterId);
  const [picked, setPicked] = useState<string[]>([]);
  const [priority, setPriority] = useState<'routine' | 'urgent'>('routine');

  const groups = useMemo(() => {
    const out = new Map<string, LabTest[]>();
    for (const t of tests.data ?? []) out.set(t.group, [...(out.get(t.group) ?? []), t]);
    return [...out.entries()];
  }, [tests.data]);

  const toggle = (code: string) => setPicked((xs) => (xs.includes(code) ? xs.filter((x) => x !== code) : [...xs, code]));

  return (
    <View style={{ gap: 12 }}>
      <ScrollView style={{ maxHeight: 380 }} contentContainerStyle={{ gap: 14 }}>
        {groups.map(([group, items]) => (
          <View key={group} style={{ gap: 8 }}>
            <Text variant="label" color={colors.subtle}>
              {group}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {items.map((t) => {
                const on = picked.includes(t.code);
                const done = alreadyOrdered.includes(t.code);
                return (
                  <PressableScale
                    key={t.code}
                    disabled={done}
                    onPress={() => toggle(t.code)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on, disabled: done }}
                    accessibilityLabel={`${t.name}${done ? ', already ordered' : ''}`}
                    style={{
                      minHeight: 38,
                      paddingHorizontal: 12,
                      borderRadius: 19,
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 6,
                      backgroundColor: on ? colors.ink : done ? colors['mint-soft'] : '#F2F4F7',
                    }}
                  >
                    {on || done ? <Icon name="check" size={13} color={on ? '#FFFFFF' : colors['mint-deep']} strokeWidth={2.6} /> : null}
                    <Text variant="label" color={on ? '#FFFFFF' : done ? colors['mint-deep'] : colors.ink}>
                      {t.name}
                    </Text>
                  </PressableScale>
                );
              })}
            </View>
          </View>
        ))}
      </ScrollView>
      <ChoiceChips
        label="Priority"
        value={priority}
        onChange={(v) => setPriority(v)}
        choices={[
          { value: 'routine', label: 'Routine' },
          { value: 'urgent', label: 'Urgent' },
        ]}
      />
      <ErrorNote message={order.error?.message ?? (tests.isError ? tests.error.message : null)} />
      <Button
        title={picked.length ? `Order ${picked.length} ${picked.length === 1 ? 'test' : 'tests'}` : 'Choose tests'}
        disabled={!picked.length}
        loading={order.isPending}
        onPress={() => order.mutate({ tests: picked, priority }, { onSuccess: onDone })}
      />
    </View>
  );
}

/* --- Lab result ---------------------------------------------------------------------------- */

export function ResultSheet({ order, tests, onClose }: { order: LabOrder | null; tests: LabTest[]; onClose: () => void }) {
  return (
    <Sheet visible={order != null} onClose={onClose} title={order ? `${order.test_name} result` : undefined}>
      {order ? <ResultForm key={order.id} order={order} test={tests.find((t) => t.code === order.test_code)} onDone={onClose} /> : null}
    </Sheet>
  );
}

function ResultForm({ order, test, onDone }: { order: LabOrder; test?: LabTest; onDone: () => void }) {
  const [value, setValue] = useState('');
  const [comment, setComment] = useState('');
  const save = useRecordResult();
  return (
    <View style={{ gap: 12 }}>
      <Text variant="caption">
        For a result from a report the patient brought, or a test done in clinic.
        {test ? ` Typical: ${rangeLabel(test.low, test.high, test.unit)}.` : ''}
      </Text>
      <TextField
        label={test ? `Value (${test.unit})` : 'Value'}
        keyboardType="decimal-pad"
        value={value}
        onChangeText={(v) => setValue(decimal(v))}
        autoFocus
      />
      <TextField label="Comment (optional)" value={comment} onChangeText={setComment} maxLength={300} />
      <ErrorNote message={save.error?.message} />
      <Button
        title="Save result"
        disabled={!value}
        loading={save.isPending}
        onPress={() => save.mutate({ orderId: order.id, value: Number(value), comment: comment.trim() || null }, { onSuccess: onDone })}
      />
    </View>
  );
}

/** Confirmation before finishing a visit: what the patient will see. */
export function FinishSheet({
  visible,
  onClose,
  onConfirm,
  loading,
  error,
  summary,
}: {
  visible: boolean;
  onClose: () => void;
  onConfirm: () => void;
  loading: boolean;
  error?: string | null;
  summary: { advice: boolean; medicines: number; tests: number };
}) {
  const lines = [
    summary.advice ? 'Your diagnosis and advice' : null,
    summary.medicines ? `${summary.medicines} ${summary.medicines === 1 ? 'medicine' : 'medicines'}, added to their medicine list` : null,
    summary.tests ? `${summary.tests} ${summary.tests === 1 ? 'test' : 'tests'} to get done` : null,
  ].filter(Boolean) as string[];
  return (
    <Sheet visible={visible} onClose={onClose} title="Finish this visit?">
      <View style={{ gap: 12 }}>
        <Text variant="body" color={colors.muted}>
          The patient gets an email that their summary is ready, and sees in the app:
        </Text>
        {lines.length ? (
          lines.map((l) => (
            <View key={l} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <Icon name="check" size={16} color={colors['mint-deep']} strokeWidth={2.4} />
              <Text variant="bodyMedium" style={{ flex: 1 }}>
                {l}
              </Text>
            </View>
          ))
        ) : (
          <Text variant="bodyMedium">That the visit happened. You haven’t added advice, medicines or tests.</Text>
        )}
        <Text variant="caption">Notes stay with the care team. You can’t change the visit after this.</Text>
        <ErrorNote message={error} />
        <Button title="Finish visit" loading={loading} onPress={onConfirm} />
        <Button title="Keep working" variant="ghost" size="md" onPress={onClose} />
      </View>
    </Sheet>
  );
}
