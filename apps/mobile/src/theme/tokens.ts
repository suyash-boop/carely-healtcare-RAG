import { colors as palette } from './palette';

export const colors = palette;

/** Background mesh used behind patient screens (radial washes over the canvas colour). */
export const mesh = {
  base: '#F3F6F5',
  sky: '#CFE3FB',
  peach: '#FCEFD6',
  mint: '#D6F1E2',
  lilac: '#E6EEFB',
} as const;

export const gradients = {
  assistant: ['#C3B8FF', '#9C8DF8', '#8573F0'],
  mascotRim: ['#7FE7FF', '#7C6CF2', '#FF8FCF'],
  blue: ['#5B9BFF', '#3D6FE8'],
  emergency: ['#E5485D', '#A3213A'],
} as const;

export const fonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

export const radii = { sm: 10, md: 16, lg: 20, xl: 28, pill: 999 } as const;

export const shadows = {
  card: {
    shadowColor: '#1F2D46',
    shadowOpacity: 0.08,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 4,
  },
  button: {
    shadowColor: '#1F2D46',
    shadowOpacity: 0.07,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 2,
  },
} as const;
