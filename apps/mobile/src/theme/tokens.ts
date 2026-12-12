import { colors as palette } from './palette';

export const colors = palette;

/** Soft colour washes behind patient screens: radial gradients over the canvas colour. */
export const mesh = {
  base: '#F3F6F5',
  washes: [
    // [colour, centre x %, centre y %, radius x %, radius y %, fade-out stop]
    { color: '#CFE3FB', cx: 0, cy: 0, rx: 110, ry: 55, stop: 0.62 },
    { color: '#FCEFD6', cx: 100, cy: 4, rx: 85, ry: 48, stop: 0.64 },
    { color: '#D6F1E2', cx: 30, cy: 100, rx: 120, ry: 55, stop: 0.62 },
    { color: '#E4F3EC', cx: 100, cy: 70, rx: 70, ry: 40, stop: 0.7 },
  ],
} as const;

/** The doctor side: a cooler, quieter wash (a calm triage workspace). */
export const clinicMesh = {
  base: '#EDF1F7',
  washes: [
    { color: '#D5E4FB', cx: 0, cy: 0, rx: 120, ry: 45, stop: 0.66 },
    { color: '#DDF3EA', cx: 100, cy: 0, rx: 80, ry: 38, stop: 0.62 },
    { color: '#E4EAF6', cx: 50, cy: 100, rx: 120, ry: 50, stop: 0.7 },
  ],
} as const;

export const gradients = {
  assistant: ['#C3B8FF', '#9C8DF8', '#8573F0'],
  /** The same violet, deeper, for surfaces that carry white text (4.5:1 across the middle). */
  assistantInk: ['#8572F2', '#6E5AEA', '#5B45DC'],
  violet: ['#A68CFF', '#6A4BF0'],
  mascotRim: ['#7FE7FF', '#7C6CF2', '#FF8FCF'],
  blue: ['#5B9BFF', '#3D6FE8'],
  // Start deepened from #E5485D so white text on it passes WCAG AA.
  emergency: ['#D43C52', '#A3213A'],
  // Deepened from #F0606F / #D93A4E so the small white allergy text passes WCAG AA.
  allergy: ['#D2404F', '#C2324A'],
  gaugeFill: ['#E4F4C8', '#D2EEA9', '#C3E890'],
} as const;

/** Pastel pairs for initials avatars, picked by name so a person always gets the same one. */
export const avatarTints = [
  { from: '#FFE3D1', to: '#F7B99C', ink: '#8A3412' },
  { from: '#D7F2E4', to: '#B5E6CC', ink: '#1D6B45' },
  { from: '#E8E1FF', to: '#D3C7FF', ink: '#4F35B8' },
  { from: '#DCEBFF', to: '#BFD7FF', ink: '#2153B5' },
  { from: '#FFF0C2', to: '#FFE08A', ink: '#8A5A00' },
  { from: '#FFE0EC', to: '#FFC2D8', ink: '#A3255A' },
] as const;

export const fonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semibold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

export const radii = { sm: 10, md: 16, lg: 20, xl: 28, sheet: 30, pill: 999 } as const;

export const shadows = {
  card: {
    shadowColor: '#1F2D46',
    shadowOpacity: 0.08,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: 16 },
    elevation: 6,
  },
  soft: {
    shadowColor: '#1F2D46',
    shadowOpacity: 0.07,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 3,
  },
  raised: {
    shadowColor: '#0E1320',
    shadowOpacity: 0.25,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  violet: {
    shadowColor: '#8573F0',
    shadowOpacity: 0.42,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 12 },
    elevation: 10,
  },
} as const;
