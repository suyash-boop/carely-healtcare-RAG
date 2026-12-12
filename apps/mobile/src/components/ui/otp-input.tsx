import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, TextInput, View, type TextInputInstance } from 'react-native';

import { i18n } from '@/lib/i18n';
import { colors, fonts } from '@/theme/tokens';

import { Text } from './text';

type Props = {
  value: string;
  onChange: (code: string) => void;
  /** Called once all digits are entered. */
  onComplete?: (code: string) => void;
  length?: number;
  error?: boolean;
  autoFocus?: boolean;
  testID?: string;
};

/** Keeps only digits, capped at the code length. Exported for tests. */
export function sanitizeCode(input: string, length: number): string {
  return input.replace(/\D/g, '').slice(0, length);
}

/**
 * One-time code boxes backed by a single hidden input, so pasting a code and the phone's
 * "from Messages / Mail" autofill both work.
 */
export function OtpInput({ value, onChange, onComplete, length = 6, error, autoFocus, testID }: Props) {
  const { t } = useTranslation('auth', { i18n });
  const inputRef = useRef<TextInputInstance>(null);
  const [focused, setFocused] = useState(false);
  const digits = value.split('');
  const activeIndex = Math.min(value.length, length - 1);

  return (
    <Pressable
      onPress={() => inputRef.current?.focus()}
      accessibilityRole="none"
      style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}
    >
      {Array.from({ length }, (_, i) => {
        const isActive = focused && i === activeIndex;
        return (
          <View
            key={i}
            // The hidden input below is what screen readers focus; the boxes only draw it.
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={{
              flex: 1,
              maxWidth: 54,
              height: 60,
              borderRadius: 16,
              backgroundColor: '#FFFFFF',
              borderWidth: isActive || error ? 1.5 : 1,
              borderColor: error ? colors.urgent : isActive ? colors.violet : colors.line,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text maxFontSizeMultiplier={1.5} style={{ fontFamily: fonts.semibold, fontSize: 24, color: colors.ink }}>
              {digits[i] ?? ''}
            </Text>
          </View>
        );
      })}
      <TextInput
        ref={inputRef}
        value={value}
        onChangeText={(text) => {
          const code = sanitizeCode(text, length);
          onChange(code);
          if (code.length === length) onComplete?.(code);
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        autoFocus={autoFocus}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        // No maxLength: a rejected character (a letter, a space from a pasted code) would still
        // count towards it and block the last digit. sanitizeCode caps the length instead.
        accessibilityLabel={t('ui.codeDigits', { length })}
        testID={testID}
        caretHidden
        style={{ position: 'absolute', opacity: 0, width: '100%', height: '100%' }}
      />
    </Pressable>
  );
}
