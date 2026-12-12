import type { ReactNode } from 'react';
import { View } from 'react-native';

import { Icon } from '@/components/icons/icon';
import { colors, fonts } from '@/theme/tokens';

import { PressableScale } from './pressable-scale';
import { Text } from './text';

export type Choice<T extends string> = { value: T; label: string; icon?: ReactNode };

type SingleProps<T extends string> = {
  multiple?: false;
  value: T | null | undefined;
  onChange: (value: T) => void;
};
type MultiProps<T extends string> = {
  multiple: true;
  value: T[];
  onChange: (value: T[]) => void;
};

type Props<T extends string> = (SingleProps<T> | MultiProps<T>) & {
  choices: Choice<T>[];
  label?: string;
  /** Read out by screen readers as the group's name. */
  accessibilityLabel?: string;
  columns?: number;
  /** Prefix for each pill's testID: `${testID}-${value}`. */
  testID?: string;
};

/** Pill choices: one answer (radio) or several (checkbox). Selected pills turn ink. */
export function ChoiceChips<T extends string>(props: Props<T>) {
  const { choices, label, columns, testID } = props;
  const isSelected = (v: T) => (props.multiple ? props.value.includes(v) : props.value === v);
  const toggle = (v: T) => {
    if (props.multiple) {
      props.onChange(props.value.includes(v) ? props.value.filter((x) => x !== v) : [...props.value, v]);
    } else {
      props.onChange(v);
    }
  };

  return (
    <View
      style={{ gap: 8 }}
      accessibilityRole={props.multiple ? undefined : 'radiogroup'}
      accessibilityLabel={props.accessibilityLabel ?? label}
    >
      {label ? (
        <Text variant="label" color={colors['ink-soft']}>
          {label}
        </Text>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {choices.map((c) => {
          const selected = isSelected(c.value);
          return (
            <PressableScale
              key={c.value}
              onPress={() => toggle(c.value)}
              accessibilityRole={props.multiple ? 'checkbox' : 'radio'}
              accessibilityState={props.multiple ? { checked: selected } : { selected }}
              accessibilityLabel={c.label}
              testID={testID ? `${testID}-${c.value}` : undefined}
              style={{
                minHeight: 44,
                paddingHorizontal: 16,
                borderRadius: 22,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
                backgroundColor: selected ? colors.ink : '#FFFFFF',
                borderWidth: 1,
                borderColor: selected ? colors.ink : colors.line,
                flexBasis: columns ? `${100 / columns - 3}%` : undefined,
                flexGrow: columns ? 1 : 0,
              }}
            >
              {selected && props.multiple ? <Icon name="check" size={14} color="#FFFFFF" strokeWidth={2.6} /> : c.icon}
              <Text
                variant="bodyMedium"
                color={selected ? '#FFFFFF' : colors.ink}
                style={{ fontFamily: selected ? fonts.semibold : fonts.medium, fontSize: 14.5 }}
              >
                {c.label}
              </Text>
            </PressableScale>
          );
        })}
      </View>
    </View>
  );
}
