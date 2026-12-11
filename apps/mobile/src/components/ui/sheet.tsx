import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut, SlideInDown, SlideOutDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { i18n } from '@/lib/i18n';
import { radii } from '@/theme/tokens';

import { IconButton } from './icon-button';
import { Text } from './text';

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
          <Animated.View
            entering={SlideInDown.springify().damping(22).stiffness(220)}
            exiting={SlideOutDown.duration(180)}
            accessibilityViewIsModal
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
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
            <View style={{ alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: '#DDE1E8' }} />
            {title ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                <Text variant="heading" style={{ flex: 1 }}>
                  {title}
                </Text>
                <IconButton icon="close" label={t('close')} variant="soft" size={40} onPress={onClose} />
              </View>
            ) : null}
            {children}
          </Animated.View>
        </View>
      ) : null}
    </Modal>
  );
}
