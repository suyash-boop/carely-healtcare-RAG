import { View } from 'react-native';

import { colors } from '@/theme/tokens';

import { Text } from './text';

type Props = {
  /** 1-based step the person is on. */
  current: number;
  total: number;
  label?: string;
};

/** Segmented progress for onboarding: done segments ink, the current one violet. */
export function Stepper({ current, total, label }: Props) {
  return (
    <View
      style={{ gap: 8 }}
      accessibilityRole="progressbar"
      accessibilityValue={{ min: 1, max: total, now: current }}
      accessibilityLabel={label ? `${label}, step ${current} of ${total}` : `Step ${current} of ${total}`}
    >
      <View style={{ flexDirection: 'row', gap: 4 }}>
        {Array.from({ length: total }, (_, i) => {
          const step = i + 1;
          const bg = step < current ? colors.ink : step === current ? colors.violet : 'rgba(14,19,32,0.1)';
          return <View key={i} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: bg }} />;
        })}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text variant="caption">
          Step {current} of {total}
        </Text>
        {label ? (
          <Text variant="caption" color={colors['ink-soft']}>
            {label}
          </Text>
        ) : null}
      </View>
    </View>
  );
}
