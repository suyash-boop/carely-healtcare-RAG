// Colours from the approved prototype. Plain CommonJS so tailwind.config.js can read it too.
// Import from '@/theme/tokens' in app code.

/** @type {Record<string, string>} */
const colors = {
  ink: '#0E1320',
  'ink-soft': '#2A3142',
  muted: '#4A5163',
  // Darkened from #6B7384 so captions pass WCAG AA (4.5:1) on the tinted surfaces too.
  subtle: '#5F6778',
  line: '#E3E6EC',

  canvas: '#F3F6F5',
  surface: '#FFFFFF',
  tile: '#F4F5F7',

  // AI violet: only for things the assistant made or does
  violet: '#7C6CF2',
  'violet-deep': '#5B3FD6',
  'violet-soft': '#ECE8FF',
  lavender: '#E3DEFB',

  blue: '#3D7EF0',
  'blue-deep': '#2459C2',
  'blue-soft': '#E6EFFE',

  mint: '#22B07D',
  'mint-deep': '#146B45',
  'mint-soft': '#E5F6EE',

  pink: '#FF5A7A',

  // Urgency, reserved for clinical meaning
  urgent: '#B32A3C',
  'urgent-soft': '#FDE7EA',
  today: '#8F5500',
  'today-soft': '#FFF2DB',
  week: '#2459C2',
  'week-soft': '#E6EFFE',
  emergency: '#D93A4E',
};

module.exports = { colors };
