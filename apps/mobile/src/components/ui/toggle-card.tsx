import type { ReactNode } from 'react';
import { View } from 'react-native';

import { colors, shadows } from '@/theme/tokens';

import { PressableScale } from './pressable-scale';
import { Text } from './text';

export function Switch({ on }: { on: boolean }) {
  return (
    <View
      // Decorative: the card around it is the switch screen readers announce.
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: 48,
        height: 28,
        borderRadius: 14,
        padding: 3,
        backgroundColor: on ? colors.violet : '#D5DAE3',
        alignItems: on ? 'flex-end' : 'flex-start',
      }}
    >
      <View style={[{ width: 22, height: 22, borderRadius: 11, backgroundColor: '#FFFFFF' }, shadows.soft]} />
    </View>
  );
}

type Props = {
  title: string;
  description?: string;
  value: boolean;
  onChange: (value: boolean) => void;
  icon?: ReactNode;
  /** Marks it as needed to continue. */
  required?: boolean;
  children?: ReactNode;
  testID?: string;
};

/** A white card with a switch, for yes/no answers that need a sentence of explanation. */
export function ToggleCard({ title, description, value, onChange, icon, required, children, testID }: Props) {
  return (
    <PressableScale
      onPress={() => onChange(!value)}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel={title}
      accessibilityHint={description}
      testID={testID}
      pressedScale={0.98}
      style={[
        {
          backgroundColor: 'rgba(255,255,255,0.94)',
          borderRadius: 20,
          padding: 16,
          gap: 10,
          borderWidth: 1.5,
          borderColor: value ? colors.violet : 'transparent',
        },
        shadows.soft,
      ]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {icon}
        <View style={{ flex: 1, gap: 3 }}>
          <Text variant="subheading">
            {title}
            {required ? <Text variant="subheading" color={colors.urgent}> *</Text> : null}
          </Text>
          {description ? <Text variant="caption" color={colors.muted}>{description}</Text> : null}
        </View>
        <Switch on={value} />
      </View>
      {children}
    </PressableScale>
  );
}
