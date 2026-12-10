import { ActivityIndicator, View } from 'react-native';

import { Icon } from '@/components/icons/icon';
import { Button } from '@/components/ui/button';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { ErrorNote } from '@/features/visits/components';
import { colors } from '@/theme/tokens';

import { useDose, useMedicinesToday, type MedicineToday } from './api';

/** Today's medicines with a tick for each dose. Opened from the home gauge. */
export function MedicinesSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const list = useMedicinesToday(visible);
  const dose = useDose();

  return (
    <Sheet visible={visible} onClose={onClose} title="Today's medicines">
      {list.isPending ? (
        <ActivityIndicator color={colors.violet} style={{ marginVertical: 24 }} />
      ) : list.isError ? (
        <ErrorNote message={list.error.message} />
      ) : list.data.length === 0 ? (
        <Text variant="body" color={colors.muted}>
          You haven’t added any medicines. You can add them in your profile.
        </Text>
      ) : (
        <View style={{ gap: 10 }}>
          {list.data.map((m) => (
            <MedicineRow
              key={m.id}
              medicine={m}
              busy={dose.isPending && dose.variables?.id === m.id}
              onTake={() => dose.mutate({ id: m.id })}
              onUndo={() => dose.mutate({ id: m.id, undo: true })}
            />
          ))}
        </View>
      )}
      <ErrorNote message={dose.error?.message} />
      <Button title="Done" variant="secondary" fullWidth onPress={onClose} />
    </Sheet>
  );
}

function MedicineRow({
  medicine: m,
  busy,
  onTake,
  onUndo,
}: {
  medicine: MedicineToday;
  busy: boolean;
  onTake: () => void;
  onUndo: () => void;
}) {
  const asNeeded = m.doses_per_day === 0;
  const done = !asNeeded && m.taken_today >= m.doses_per_day;
  const detail = [m.dose, m.frequency].filter(Boolean).join(', ');

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        padding: 12,
        borderRadius: 20,
        backgroundColor: done ? colors['mint-soft'] : colors.tile,
      }}
    >
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: 20,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: done ? colors.mint : '#FFFFFF',
        }}
      >
        <Icon name={done ? 'check' : 'pill'} size={19} color={done ? '#FFFFFF' : colors['ink-soft']} strokeWidth={done ? 2.6 : 1.9} />
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        <Text variant="bodyMedium" numberOfLines={1}>
          {m.name}
        </Text>
        {detail ? <Text variant="caption">{detail}</Text> : null}
        {!asNeeded ? (
          <View style={{ flexDirection: 'row', gap: 4 }} accessibilityLabel={`${m.taken_today} of ${m.doses_per_day} taken today`}>
            {Array.from({ length: m.doses_per_day }, (_, i) => (
              <View
                key={i}
                style={{
                  width: 18,
                  height: 5,
                  borderRadius: 3,
                  backgroundColor: i < m.taken_today ? colors.mint : colors.line,
                }}
              />
            ))}
          </View>
        ) : (
          <Text variant="caption">Taken {m.taken_today} times today</Text>
        )}
      </View>
      {m.taken_today > 0 ? (
        <PressableScale
          onPress={onUndo}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={`Undo last dose of ${m.name}`}
          style={{ height: 36, paddingHorizontal: 10, justifyContent: 'center' }}
        >
          <Text variant="label" color={colors.muted}>
            Undo
          </Text>
        </PressableScale>
      ) : null}
      {!done ? (
        <Button
          title={busy ? 'Saving' : 'Taken'}
          size="md"
          onPress={onTake}
          loading={busy}
          accessibilityHint={`Marks a dose of ${m.name} as taken now`}
        />
      ) : null}
    </View>
  );
}
