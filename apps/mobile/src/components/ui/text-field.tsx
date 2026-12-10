import { forwardRef, useState, type ReactNode } from 'react';
import { TextInput, View, type TextInputInstance, type TextInputProps } from 'react-native';

import { colors, fonts } from '@/theme/tokens';

import { Text } from './text';

type Props = Omit<TextInputProps, 'style'> & {
  label: string;
  helper?: string;
  error?: string;
  leading?: ReactNode;
  trailing?: ReactNode;
};

/** Labelled text input with helper and error text. The border turns violet while focused. */
export const TextField = forwardRef<TextInputInstance, Props>(function TextField(
  { label, helper, error, leading, trailing, onFocus, onBlur, editable = true, ...input },
  ref,
) {
  const [focused, setFocused] = useState(false);
  const borderColor = error ? colors.urgent : focused ? colors.violet : colors.line;

  return (
    <View style={{ gap: 6 }}>
      <Text variant="label" color={colors['ink-soft']}>
        {label}
      </Text>
      <View
        style={{
          minHeight: 54,
          borderRadius: 16,
          backgroundColor: editable ? '#FFFFFF' : '#F2F4F7',
          borderWidth: focused || error ? 1.5 : 1,
          borderColor,
          paddingHorizontal: 16,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 10,
          shadowColor: colors.violet,
          shadowOpacity: focused ? 0.18 : 0,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: 0 },
        }}
      >
        {leading}
        <TextInput
          ref={ref}
          accessibilityLabel={label}
          accessibilityHint={error ?? helper}
          placeholderTextColor={colors.subtle}
          editable={editable}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={{
            flex: 1,
            // Lets the input shrink so a trailing unit or button stays visible in narrow fields.
            minWidth: 0,
            minHeight: 52,
            fontFamily: fonts.regular,
            fontSize: 16,
            color: colors.ink,
            // Web draws its own focus outline; the border colour already shows focus.
            outlineStyle: 'none',
            ...(input.multiline ? { minHeight: 92, paddingVertical: 14, textAlignVertical: 'top' } : null),
          } as object}
          {...input}
        />
        {trailing}
      </View>
      {error ? (
        <Text variant="caption" color={colors.urgent}>
          {error}
        </Text>
      ) : helper ? (
        <Text variant="caption">{helper}</Text>
      ) : null}
    </View>
  );
});
