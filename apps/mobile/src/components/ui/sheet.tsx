import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import Animated, { Easing, FadeIn, FadeOut, SlideInDown, SlideOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { i18n } from '@/lib/i18n';
import { radii } from '@/theme/tokens';

import { IconButton } from './icon-button';
import { Text } from './text';

// A smooth slide with no overshoot: fast at first, settling gently into place (the curve
// iOS uses for its own sheets). Closing speeds up as it leaves.
const SLIDE_UP = SlideInDown.duration(320).easing(Easing.bezier(0.32, 0.72, 0, 1));
const SLIDE_DOWN = SlideOutDown.duration(220).easing(Easing.bezier(0.4, 0, 1, 1));

type Props = {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
};

/**
 * Bottom sheet: slides up over a dimmed backdrop; tap outside or the close button to dismiss.
 * Reanimated's entering/exiting animations follow the phone's reduce-motion setting.
 */
export function Sheet({ visible, onClose, title, children }: Props) {
  const { t } = useTranslation('common', { i18n });
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      {visible ? (
        <View style={StyleSheet.absoluteFill}>
          <Animated.View entering={FadeIn.duration(180)} exiting={FadeOut.duration(150)} style={StyleSheet.absoluteFill}>
            <Pressable
              style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(14,19,32,0.32)' }]}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={t('close')}
            />
          </Animated.View>
          {/* Lifts the sheet above the keyboard (edge-to-edge Android doesn't resize for it).
              box-none: taps above the sheet still reach the backdrop and close it. */}
          <KeyboardAvoidingView
            behavior="padding"
            pointerEvents="box-none"
            style={[StyleSheet.absoluteFill, { justifyContent: 'flex-end', paddingTop: insets.top + 8 }]}
          >
          <Animated.View
            entering={SLIDE_UP}
            exiting={SLIDE_DOWN}
            accessibilityViewIsModal
            style={{
              maxHeight: '100%',
              backgroundColor: '#FFFFFF',
              borderTopLeftRadius: radii.sheet,
              borderTopRightRadius: radii.sheet,
              paddingTop: 10,
              paddingHorizontal: 20,
              paddingBottom: Math.max(insets.bottom, 16) + 12,
              gap: 12,
              shadowColor: '#1F2D46',
              shadowOpacity: 0.18,
              shadowRadius: 40,
              shadowOffset: { width: 0, height: -16 },
              elevation: 24,
            }}
          >
            <View
              importantForAccessibility="no"
              style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: '#DDE1E8' }}
            />
            {title ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <Text variant="heading" style={{ flex: 1 }} accessibilityRole="header">
                  {title}
                </Text>
                <IconButton icon="close" label={t('close')} variant="soft" size={40} onPress={onClose} />
              </View>
            ) : null}
            {children}
          </Animated.View>
          </KeyboardAvoidingView>
        </View>
      ) : null}
    </Modal>
  );
}
