import { LinearGradient } from 'expo-linear-gradient';
import { View } from 'react-native';

import { Icon } from '@/components/icons/icon';
import { Text } from '@/components/ui/text';
import { allergyState } from '@/features/clinical/format';
import { colors, gradients } from '@/theme/tokens';

type Props = {
  patient: { allergies: { substance: string; severity: string }[]; no_known_allergies: boolean };
  /** Compact: one line, for queue cards. */
  compact?: boolean;
};

/**
 * Allergies, pinned wherever a doctor sees a patient. Red gradient when there are any,
 * a quiet mint pill when there are none, and a neutral warning when nobody has asked.
 */
export function AllergyPill({ patient, compact }: Props) {
  const state = allergyState(patient);
  const height = compact ? 26 : 34;
  const textStyle = { fontSize: compact ? 12 : 13.5 };

  if (state.kind === 'allergies') {
    return (
      <LinearGradient
        colors={[...gradients.allergy]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        accessible
        accessibilityRole="text"
        accessibilityLabel={`Warning. ${state.text}`}
        style={{
          minHeight: height,
          borderRadius: height / 2,
          paddingHorizontal: compact ? 10 : 14,
          paddingVertical: compact ? 4 : 7,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 6,
          alignSelf: 'flex-start',
          maxWidth: '100%',
        }}
      >
        <Icon name="alert" size={compact ? 13 : 15} color="#FFFFFF" strokeWidth={2.2} />
        <Text variant="label" color="#FFFFFF" numberOfLines={compact ? 1 : 2} style={[textStyle, { flexShrink: 1 }]}>
          {state.text}
        </Text>
      </LinearGradient>
    );
  }

  const none = state.kind === 'none';
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={state.text}
      style={{
        minHeight: height,
        borderRadius: height / 2,
        paddingHorizontal: compact ? 10 : 14,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        alignSelf: 'flex-start',
        backgroundColor: none ? colors['mint-soft'] : colors['today-soft'],
      }}
    >
      <Icon
        name={none ? 'check' : 'alert'}
        size={compact ? 12 : 14}
        color={none ? colors['mint-deep'] : colors.today}
        strokeWidth={2.2}
      />
      <Text variant="label" color={none ? colors['mint-deep'] : colors.today} style={textStyle}>
        {state.text}
      </Text>
    </View>
  );
}
