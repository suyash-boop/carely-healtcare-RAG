import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { KeyboardAwareScrollView, KeyboardStickyView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { MeshBackground } from '@/components/ui/mesh-background';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Stepper } from '@/components/ui/stepper';
import { Text } from '@/components/ui/text';
import { i18n } from '@/lib/i18n';
import { colors } from '@/theme/tokens';

type Props = {
  title: string;
  subtitle?: string;
  step?: { current: number; total: number; label: string };
  children: ReactNode;
  primary: { title: string; onPress: () => void; loading?: boolean; disabled?: boolean };
  /** "Skip for now" style secondary action under the main button. */
  secondary?: { title: string; onPress: () => void };
  /** Error from the server, shown above the buttons. */
  error?: string | null;
  showBack?: boolean;
  /** Extra content in the header's right side (e.g. sign out). */
  headerRight?: ReactNode;
  /**
   * Opened from Settings to change one answer: no progress or skip, a back button,
   * and the main button says "Save".
   */
  editing?: boolean;
  /** On the screen's root, so end-to-end tests can tell which step is showing. */
  testID?: string;
};

/**
 * Layout for every sign-in and onboarding step: back button and progress at the top,
 * a large title, the form, and the main action pinned to the bottom above the keyboard.
 */
export function FormScreen({
  title,
  subtitle,
  step,
  children,
  primary,
  secondary,
  error,
  showBack = true,
  headerRight,
  editing = false,
  testID,
}: Props) {
  const { t } = useTranslation('common', { i18n });
  const insets = useSafeAreaInsets();
  const back = () => (router.canGoBack() ? router.back() : router.replace('/welcome'));
  const [footerHeight, setFooterHeight] = useState(96);
  const footerBottom = Math.max(insets.bottom, 16) + 6;
  // How much of the footer shows above the open keyboard (it drops its safe-area padding).
  const footerOverKeyboard = footerHeight - footerBottom + 12;

  return (
    <View style={{ flex: 1 }} testID={testID}>
      <MeshBackground />
      <View style={{ flex: 1 }}>
        <View style={{ paddingTop: insets.top + 10, paddingHorizontal: 20, gap: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}>
            {showBack || editing ? <IconButton icon="back" label={t('back')} size={44} onPress={back} testID="form-back" /> : null}
            <View style={{ flex: 1 }}>{step && !editing ? <Stepper current={step.current} total={step.total} label={step.label} /> : null}</View>
            {headerRight}
          </View>
        </View>

        {/* Keeps the focused box above the keyboard and the main button riding on it
            (edge-to-edge Android doesn't resize the screen for the keyboard). */}
        <KeyboardAwareScrollView
          keyboardShouldPersistTaps="handled"
          bottomOffset={footerOverKeyboard + 16}
          extraKeyboardSpace={footerOverKeyboard}
          contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 22, paddingBottom: 24, gap: 22 }}
          showsVerticalScrollIndicator={false}
        >
          <View style={{ gap: 8 }}>
            <Text variant="title" accessibilityRole="header">
              {title}
            </Text>
            {subtitle ? (
              <Text variant="body" color={colors.muted}>
                {subtitle}
              </Text>
            ) : null}
          </View>
          {children}
        </KeyboardAwareScrollView>

        {/* Over the keyboard the safe-area padding isn't needed: drop it to a small gap. */}
        <KeyboardStickyView offset={{ opened: footerBottom - 12 }}>
          <View
            onLayout={(e) => setFooterHeight(e.nativeEvent.layout.height)}
            style={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: footerBottom, gap: 10 }}
          >
          {error ? (
            <View
              accessibilityLiveRegion="polite"
              style={{ backgroundColor: colors['urgent-soft'], borderRadius: 14, paddingVertical: 10, paddingHorizontal: 14 }}
            >
              <Text variant="label" color={colors.urgent}>
                {error}
              </Text>
            </View>
          ) : null}
          <Button
            title={editing ? t('save') : primary.title}
            onPress={primary.onPress}
            loading={primary.loading}
            disabled={primary.disabled}
            testID="form-primary"
            fullWidth
          />
          {secondary && !editing ? (
            <PressableScale
              onPress={secondary.onPress}
              accessibilityRole="button"
              testID="form-secondary"
              style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
            >
              <Text variant="bodyMedium" color={colors.muted}>
                {secondary.title}
              </Text>
            </PressableScale>
          ) : null}
          </View>
        </KeyboardStickyView>
      </View>
    </View>
  );
}
