import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { colors } from '@/theme/tokens';

/**
 * The app's own line icons: 24px grid, 1.8px rounded strokes. Not a generic icon library.
 * Filled variants exist where the design calls for them (active tab, AI sparkle).
 */
const STROKE_ICONS = {
  menu: ['M5 8.5h14', 'M5 15.5h14'],
  bell: ['M6.5 9.5a5.5 5.5 0 0 1 11 0c0 5.5 2 7 2 7h-15s2-1.5 2-7', 'M10.2 19.5a2 2 0 0 0 3.6 0'],
  back: ['M14.5 6l-6 6 6 6'],
  chevronRight: ['M9.5 6l6 6-6 6'],
  close: ['M6 6l12 12', 'M18 6L6 18'],
  check: ['M5 12.5l4.5 4.5L19 7.5'],
  plus: ['M12 5v14', 'M5 12h14'],
  search: ['M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z', 'M20 20l-3.6-3.6'],
  arrowUpRight: ['M7 17L17 7', 'M9 7h8v8'],
  send: ['M20.5 3.5L10 14', 'M20.5 3.5l-6.5 17-4-6.5-6.5-4z'],
  chat: ['M7 4.5h10a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-5.5L7 20v-3.5a3 3 0 0 1-3-3v-6a3 3 0 0 1 3-3z', 'M8.5 9.5h7', 'M8.5 12.5h4.5'],
  document: ['M7 3.5h7l4 4v13H7z', 'M14 3.5v4h4', 'M10 13h5', 'M10 16.5h5'],
  mic: ['M5.5 11a6.5 6.5 0 0 0 13 0', 'M12 17.5V21'],
  copy: [
    'M11 8h6a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3h-6a3 3 0 0 1-3-3v-6a3 3 0 0 1 3-3z',
    'M16 8V6.5A2.5 2.5 0 0 0 13.5 4h-7A2.5 2.5 0 0 0 4 6.5v7A2.5 2.5 0 0 0 6.5 16H8',
  ],
  thumbUp: ['M7.5 10.5v9h-3v-9z', 'M7.5 10.5L11 3.5a2.2 2.2 0 0 1 2.2 2.2V9h5.3a2 2 0 0 1 2 2.3l-1.1 6.6a2 2 0 0 1-2 1.6H7.5'],
  speaker: ['M4 9.5h3.5L12 5.5v13l-4.5-4H4z', 'M15.5 9a4 4 0 0 1 0 6', 'M18 6.5a7.5 7.5 0 0 1 0 11'],
  records: [
    'M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 7.5 2.8C19.5 15.4 12 20 12 20z',
    'M12 10.5v5',
    'M9.5 13h5',
  ],
  settings: [
    // Eight even teeth on a round body (generated: outer r 9.6, root r 7.3).
    'M9.87 5.02L10.17 2.58L13.83 2.58L14.13 5.02A7.3 7.3 0 0 1 15.43 5.55L15.43 5.55L17.37 4.04L19.96 6.63L18.45 8.57A7.3 7.3 0 0 1 18.98 9.87L18.98 9.87L21.42 10.17L21.42 13.83L18.98 14.13A7.3 7.3 0 0 1 18.45 15.43L18.45 15.43L19.96 17.37L17.37 19.96L15.43 18.45A7.3 7.3 0 0 1 14.13 18.98L14.13 18.98L13.83 21.42L10.17 21.42L9.87 18.98A7.3 7.3 0 0 1 8.57 18.45L8.57 18.45L6.63 19.96L4.04 17.37L5.55 15.43A7.3 7.3 0 0 1 5.02 14.13L5.02 14.13L2.58 13.83L2.58 10.17L5.02 9.87A7.3 7.3 0 0 1 5.55 8.57L5.55 8.57L4.04 6.63L6.63 4.04L8.57 5.55A7.3 7.3 0 0 1 9.87 5.02Z',
  ],
  camera: [
    'M4 8.8a2.3 2.3 0 0 1 2.3-2.3h1.9l1.6-2h4.4l1.6 2h1.9A2.3 2.3 0 0 1 20 8.8v8.4a2.3 2.3 0 0 1-2.3 2.3H6.3A2.3 2.3 0 0 1 4 17.2z',
    'M12 16.3a3.3 3.3 0 1 0 0-6.6 3.3 3.3 0 0 0 0 6.6z',
  ],
  phone: ['M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2'],
  alert: ['M12 3.5l9.5 16.5h-19z', 'M12 10v4.5', 'M12 17.4v.01'],
  pulse: ['M3 12h4l2-5 4 10 2-5h6'],
  lock: ['M6.5 10.5h11a1.5 1.5 0 0 1 1.5 1.5v7a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 19v-7a1.5 1.5 0 0 1 1.5-1.5z', 'M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5'],
  user: ['M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', 'M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6'],
  pill: ['M10.5 20.5l10-10a5 5 0 0 0-7-7l-10 10a5 5 0 0 0 7 7z', 'M8.5 8.5l7 7'],
  clock: ['M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17z', 'M12 7.5V12l3 2'],
  video: ['M4.5 7h9a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z', 'M15.5 10.5l5-3v9l-5-3'],
  location: ['M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z', 'M12 12.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4z'],
  refresh: ['M19.5 12a7.5 7.5 0 1 1-2.2-5.3', 'M19.5 4.5v4h-4'],
  queue: ['M9.5 6.5h10', 'M9.5 12h10', 'M9.5 17.5h7', 'M4.5 6.5h.01', 'M4.5 12h.01', 'M4.5 17.5h.01'],
  users: [
    'M9 11.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
    'M2.5 20c1.2-3.4 3.6-5 6.5-5s5.3 1.6 6.5 5',
    'M16 4.8a3.3 3.3 0 0 1 0 6.4',
    'M18 15.4c1.6.7 2.8 2.2 3.5 4.6',
  ],
  flask: ['M9.5 3.5h5', 'M10.5 3.5V9L5 18.5A1.6 1.6 0 0 0 6.4 21h11.2a1.6 1.6 0 0 0 1.4-2.5L13.5 9V3.5', 'M7.6 15.5h8.8'],
  thermometer: ['M10 14.5V5a2 2 0 0 1 4 0v9.5a4 4 0 1 1-4 0z', 'M12 9v8'],
  drop: ['M12 3.5s6 6.6 6 11a6 6 0 0 1-12 0c0-4.4 6-11 6-11z'],
  heart: ['M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 7.5 2.8C19.5 15.4 12 20 12 20z'],
  rx: ['M7 20V4.5h5a3.75 3.75 0 0 1 0 7.5H7', 'M11 12l7.5 8.5', 'M18.5 13.5l-5.5 6.5'],
  note: [
    'M7 3.5h10a1.5 1.5 0 0 1 1.5 1.5v14a1.5 1.5 0 0 1-1.5 1.5H7A1.5 1.5 0 0 1 5.5 19V5A1.5 1.5 0 0 1 7 3.5z',
    'M9 8.5h6',
    'M9 12h6',
    'M9 15.5h3.5',
  ],
  upload: ['M12 15.5V4.5', 'M7.5 9L12 4.5 16.5 9', 'M5 15v3.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V15'],
  download: ['M12 4.5v11', 'M7.5 11l4.5 4.5 4.5-4.5', 'M5 15v3.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V15'],
  globe: [
    'M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17z',
    'M3.5 12h17',
    'M12 3.5c2.3 2.3 3.4 5.1 3.4 8.5s-1.1 6.2-3.4 8.5c-2.3-2.3-3.4-5.1-3.4-8.5s1.1-6.2 3.4-8.5z',
  ],
  shield: ['M12 3.5l7 2.8v5.4c0 4.4-2.9 7.6-7 8.8-4.1-1.2-7-4.4-7-8.8V6.3z', 'M9 12l2.2 2.2L15.2 10'],
  mail: ['M5 5.5h14A1.5 1.5 0 0 1 20.5 7v10a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 17V7A1.5 1.5 0 0 1 5 5.5z', 'M4 7l8 6 8-6'],
  logout: ['M13.5 4.5h-7A1.5 1.5 0 0 0 5 6v12a1.5 1.5 0 0 0 1.5 1.5h7', 'M10 12h10.5', 'M17 8.5l3.5 3.5-3.5 3.5'],
  info: ['M12 20.5a8.5 8.5 0 1 0 0-17 8.5 8.5 0 0 0 0 17z', 'M12 11v5.5', 'M12 7.8v.01'],
  library: ['M5 4.5h3.5v15H5z', 'M10.5 4.5H14v15h-3.5z', 'M16 5.6l3.3-.9 3.2 13.8-3.4.9z'],
  chart: ['M4.5 19.5h15', 'M7 16v-4', 'M11 16V8', 'M15 16v-6', 'M19 16V5.5'],
  stethoscope: [
    'M6 3.5v5a4.5 4.5 0 0 0 9 0v-5',
    'M10.5 13v2a5 5 0 0 0 10 0v-2',
    'M20.5 13a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6z',
  ],
} as const;

type StrokeIconName = keyof typeof STROKE_ICONS | 'calendar' | 'image' | 'more' | 'home';
type FilledIconName = 'homeFilled' | 'sparkle' | 'sparkleDuo';
export type IconName = StrokeIconName | FilledIconName;

type Props = {
  name: IconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
};

export function Icon({ name, size = 20, color = colors.ink, strokeWidth = 1.8 }: Props) {
  const stroke = {
    stroke: color,
    strokeWidth,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none',
  };

  let body: React.ReactNode;
  switch (name) {
    case 'homeFilled':
      body = <Path d="M4 10.6L12 4l8 6.6V19a1.5 1.5 0 0 1-1.5 1.5H15v-5.2H9v5.2H5.5A1.5 1.5 0 0 1 4 19z" fill={color} />;
      break;
    case 'home':
      body = <Path d="M4 10.6L12 4l8 6.6V19a1.5 1.5 0 0 1-1.5 1.5H15v-5.2H9v5.2H5.5A1.5 1.5 0 0 1 4 19z" {...stroke} />;
      break;
    case 'sparkle':
      body = (
        <>
          <Path d="M10 3l1.9 5.6L17.5 10.5l-5.6 1.9L10 18l-1.9-5.6L2.5 10.5l5.6-1.9z" fill={color} />
          <Path d="M18.5 13l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9z" fill={color} />
        </>
      );
      break;
    case 'sparkleDuo':
      body = (
        <>
          <Path d="M10 3l1.9 5.6L17.5 10.5l-5.6 1.9L10 18l-1.9-5.6L2.5 10.5l5.6-1.9z" fill={color} />
          <Path d="M18.5 13l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9z" fill={color} opacity={0.55} />
        </>
      );
      break;
    case 'calendar':
      body = (
        <>
          <Rect x="3.5" y="5" width="17" height="15.5" rx="3.5" {...stroke} />
          <Path d="M3.5 10h17M8 3v4M16 3v4" {...stroke} />
          <Circle cx="8.5" cy="14" r="0.95" fill={color} />
          <Circle cx="12" cy="14" r="0.95" fill={color} />
          <Circle cx="15.5" cy="14" r="0.95" fill={color} />
          <Circle cx="8.5" cy="17.2" r="0.95" fill={color} />
        </>
      );
      break;
    case 'image':
      body = (
        <>
          <Rect x="3.5" y="4.5" width="17" height="15" rx="3.5" {...stroke} />
          <Circle cx="9" cy="10" r="1.6" {...stroke} />
          <Path d="M20.5 15.5l-4.5-4.5-7.5 8.5" {...stroke} />
        </>
      );
      break;
    case 'more':
      body = (
        <>
          <Circle cx="12" cy="5.5" r="1.9" fill={color} />
          <Circle cx="12" cy="12" r="1.9" fill={color} />
          <Circle cx="12" cy="18.5" r="1.9" fill={color} />
        </>
      );
      break;
    default: {
      const paths = STROKE_ICONS[name];
      body = (
        <>
          {name === 'mic' ? <Rect x="9" y="3" width="6" height="11" rx="3" {...stroke} /> : null}
          {name === 'settings' ? <Circle cx="12" cy="12" r="2.9" {...stroke} /> : null}
          {paths.map((d) => (
            <Path key={d} d={d} {...stroke} />
          ))}
        </>
      );
    }
  }

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {body}
    </Svg>
  );
}
