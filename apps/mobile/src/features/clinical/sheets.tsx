import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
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
  const { t } = useTranslation('records');
  return (
    <Sheet visible={visible} onClose={onClose} title={t('clinic.recordVitals')}>
      {visible ? <VitalsForm encounterId={encounterId} onDone={onClose} /> : null}
    </Sheet>
  );
}

function VitalsForm({ encounterId, onDone }: { encounterId: string; onDone: () => void }) {
  const { t } = useTranslation('records');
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
    <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 520, flexShrink: 1 }} contentContainerStyle={{ gap: 12 }}>
      <Text variant="caption">{t('clinic.vitalsIntro')}</Text>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <TextField label={t('clinic.systolic')} placeholder="120" keyboardType="number-pad" value={f.sys} onChangeText={(v) => set('sys', whole(v))} />
        </View>
        <View style={{ flex: 1 }}>
          <TextField label={t('clinic.diastolic')} placeholder="80" keyboardType="number-pad" value={f.dia} onChangeText={(v) => set('dia', whole(v))} />
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <TextField label={t('clinic.heartRateBpm')} placeholder="72" keyboardType="number-pad" value={f.hr} onChangeText={(v) => set('hr', whole(v))} />
        </View>
        <View style={{ flex: 1 }}>
          <TextField label={t('clinic.oxygenPct')} placeholder="98" keyboardType="number-pad" value={f.spo2} onChangeText={(v) => set('spo2', whole(v))} />
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <TextField label={t('clinic.temperatureC')} placeholder="36.8" keyboardType="decimal-pad" value={f.temp} onChangeText={(v) => set('temp', decimal(v))} />
        </View>
        <View style={{ flex: 1 }}>
          <TextField label={t('clinic.breathsPerMin')} placeholder="16" keyboardType="number-pad" value={f.rr} onChangeText={(v) => set('rr', whole(v, 2))} />
        </View>
      </View>
      <TextField label={t('clinic.weightKg')} placeholder="68" keyboardType="decimal-pad" value={f.wt} onChangeText={(v) => set('wt', decimal(v))} />
      <ErrorNote message={halfBp ? t('clinic.bothBp') : save.error?.message} />
      <Button title={t('clinic.saveVitals')} disabled={empty || halfBp} loading={save.isPending} onPress={() => save.mutate(body, { onSuccess: onDone })} />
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
  const { t } = useTranslation('records');
  return (
    <Sheet visible={visible} onClose={onClose} title={t('clinic.orderTests')}>
      {visible ? <LabOrderForm encounterId={encounterId} onDone={onClose} alreadyOrdered={alreadyOrdered} /> : null}
    </Sheet>
  );
}

function LabOrderForm({ encounterId, onDone, alreadyOrdered }: { encounterId: string; onDone: () => void; alreadyOrdered: string[] }) {
  const { t } = useTranslation('records');
  const tests = useLabTests();
  const order = useOrderLabs(encounterId);
  const [picked, setPicked] = useState<string[]>([]);
  const [priority, setPriority] = useState<'routine' | 'urgent'>('routine');

  const groups = useMemo(() => {
    const out = new Map<string, LabTest[]>();
    for (const test of tests.data ?? []) out.set(test.group, [...(out.get(test.group) ?? []), test]);
    return [...out.entries()];
  }, [tests.data]);

  const toggle = (code: string) => setPicked((xs) => (xs.includes(code) ? xs.filter((x) => x !== code) : [...xs, code]));

  return (
    <View style={{ gap: 12 }}>
      <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 380, flexShrink: 1 }} contentContainerStyle={{ gap: 14 }}>
        {groups.map(([group, items]) => (
          <View key={group} style={{ gap: 8 }}>
            <Text variant="label" color={colors.subtle}>
              {group}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {items.map((test) => {
                const on = picked.includes(test.code);
                const done = alreadyOrdered.includes(test.code);
                return (
                  <PressableScale
                    key={test.code}
                    disabled={done}
                    onPress={() => toggle(test.code)}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on, disabled: done }}
                    accessibilityLabel={done ? t('clinic.alreadyOrdered', { name: test.name }) : test.name}
                    hitSlop={{ top: 3, bottom: 3 }}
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
                      {test.name}
                    </Text>
                  </PressableScale>
                );
              })}
            </View>
          </View>
        ))}
      </ScrollView>
      <ChoiceChips
        label={t('clinic.priority')}
        value={priority}
        onChange={(v) => setPriority(v)}
        choices={[
          { value: 'routine', label: t('clinic.routine') },
          { value: 'urgent', label: t('clinic.urgent') },
        ]}
      />
      <ErrorNote message={order.error?.message ?? (tests.isError ? tests.error.message : null)} />
      <Button
        title={picked.length ? t('clinic.orderCount', { count: picked.length }) : t('clinic.chooseTests')}
        disabled={!picked.length}
        loading={order.isPending}
        onPress={() => order.mutate({ tests: picked, priority }, { onSuccess: onDone })}
      />
    </View>
  );
}

/* --- Lab result ---------------------------------------------------------------------------- */

export function ResultSheet({ order, tests, onClose }: { order: LabOrder | null; tests: LabTest[]; onClose: () => void }) {
  const { t } = useTranslation('records');
  return (
    <Sheet visible={order != null} onClose={onClose} title={order ? t('clinic.resultTitle', { test: order.test_name }) : undefined}>
      {order ? <ResultForm key={order.id} order={order} test={tests.find((x) => x.code === order.test_code)} onDone={onClose} /> : null}
    </Sheet>
  );
}

function ResultForm({ order, test, onDone }: { order: LabOrder; test?: LabTest; onDone: () => void }) {
  const { t } = useTranslation('records');
  const [value, setValue] = useState('');
  const [comment, setComment] = useState('');
  const save = useRecordResult();
  return (
    <View style={{ gap: 12 }}>
      <Text variant="caption">
        {t('clinic.resultIntro')}
        {test ? t('clinic.resultTypical', { range: rangeLabel(test.low, test.high, test.unit) }) : ''}
      </Text>
      <TextField
        label={test ? t('clinic.valueUnit', { unit: test.unit }) : t('clinic.value')}
        keyboardType="decimal-pad"
        value={value}
        onChangeText={(v) => setValue(decimal(v))}
        autoFocus
      />
      <TextField label={t('clinic.commentOptional')} value={comment} onChangeText={setComment} maxLength={300} />
      <ErrorNote message={save.error?.message} />
      <Button
        title={t('clinic.saveResult')}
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
  const { t } = useTranslation('records');
  const lines = [
    summary.advice ? t('clinic.finishAdvice') : null,
    summary.medicines ? t('clinic.finishMedicines', { count: summary.medicines }) : null,
    summary.tests ? t('clinic.finishTests', { count: summary.tests }) : null,
  ].filter(Boolean) as string[];
  return (
    <Sheet visible={visible} onClose={onClose} title={t('clinic.finishTitle')}>
      <View style={{ gap: 12 }}>
        <Text variant="body" color={colors.muted}>
          {t('clinic.finishIntro')}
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
          <Text variant="bodyMedium">{t('clinic.finishNothing')}</Text>
        )}
        <Text variant="caption">{t('clinic.finishNotes')}</Text>
        <ErrorNote message={error} />
        <Button title={t('clinic.finishVisit')} loading={loading} onPress={onConfirm} />
        <Button title={t('clinic.keepWorking')} variant="ghost" size="md" onPress={onClose} />
      </View>
    </Sheet>
  );
}
