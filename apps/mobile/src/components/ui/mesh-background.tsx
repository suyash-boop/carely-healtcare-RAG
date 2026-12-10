import { StyleSheet, View } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import { useSvgId } from '@/lib/svg-id';
import { clinicMesh, mesh as patientMesh } from '@/theme/tokens';

/**
 * The soft sky / peach / mint wash behind patient screens (or the cooler clinic wash behind
 * doctor screens).
 * Drawn in a 100x100 box stretched to the screen, so the washes scale with any phone size.
 */
export function MeshBackground({ variant = 'patient' }: { variant?: 'patient' | 'clinic' }) {
  const id = useSvgId('mesh');
  const mesh = variant === 'clinic' ? clinicMesh : patientMesh;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
        <Defs>
          {mesh.washes.map((w, i) => (
            <RadialGradient
              key={i}
              id={`${id}-${i}`}
              cx={w.cx}
              cy={w.cy}
              rx={w.rx}
              ry={w.ry}
              fx={w.cx}
              fy={w.cy}
              gradientUnits="userSpaceOnUse"
            >
              <Stop offset="0" stopColor={w.color} stopOpacity={1} />
              <Stop offset={w.stop} stopColor={w.color} stopOpacity={0} />
            </RadialGradient>
          ))}
        </Defs>
        <Rect x="0" y="0" width="100" height="100" fill={mesh.base} />
        {mesh.washes.map((_, i) => (
          <Rect key={i} x="0" y="0" width="100" height="100" fill={`url(#${id}-${i})`} />
        ))}
      </Svg>
    </View>
  );
}
