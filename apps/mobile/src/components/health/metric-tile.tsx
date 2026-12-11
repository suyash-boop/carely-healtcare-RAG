import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { PressableScale } from '@/components/ui/pressable-scale';
import { Text } from '@/components/ui/text';
import { colors } from '@/theme/tokens';

type Part = { value: string; unit?: string };

type Props = {
  icon: ReactNode;
  label: string;
  /** One or more number + unit pairs, e.g. [{value: '7', unit: 'h'}, {value: '45', unit: 'm'}]. */
  parts: Part[];
  onPress?: () => void;
};

/** Small grey tile: glossy icon and label on top, a large number with small units below. */
export function MetricTile({ icon, label, parts, onPress }: Props) {
  const { t } = useTranslation('home');
  const empty = parts.every((p) => p.value === '–');
  const value = empty ? t('noReadingYet') : parts.map((p) => `${p.value} ${p.unit ?? ''}`.trim()).join(' ');
  const spoken = t(onPress ? 'metricA11yTap' : 'metricA11y', { label, value });
  return (
    <PressableScale
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={spoken}
      style={{ flex: 1, backgroundColor: '#F4F5F7', borderRadius: 20, paddingVertical: 12, paddingLeft: 10, paddingRight: 8, gap: 10 }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
        {icon}
        <Text variant="label" color={colors['ink-soft']} numberOfLines={1} style={{ flexShrink: 1 }}>
          {label}
        </Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 3 }}>
        {parts.map((p, i) => (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'baseline', gap: 2, marginLeft: i > 0 ? 2 : 0 }}>
            <Text variant="number">{p.value}</Text>
            {p.unit ? (
              <Text variant="label" color={colors.muted}>
                {p.unit}
              </Text>
            ) : null}
          </View>
        ))}
      </View>
    </PressableScale>
  );
}
