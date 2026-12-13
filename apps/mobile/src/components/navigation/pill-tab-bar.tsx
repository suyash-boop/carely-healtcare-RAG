import type { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/icons/icon';
import { PressableScale } from '@/components/ui/pressable-scale';
import { colors, shadows } from '@/theme/tokens';

type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

const ICONS: Record<string, { icon: IconName; active?: IconName }> = {
  home: { icon: 'home', active: 'homeFilled' },
  records: { icon: 'records' },
  visits: { icon: 'calendar' },
  settings: { icon: 'settings' },
  // Doctor tabs
  queue: { icon: 'queue' },
  patients: { icon: 'users' },
  schedule: { icon: 'calendar' },
  // Admin tabs
  doctors: { icon: 'stethoscope' },
  library: { icon: 'library' },
  search: { icon: 'search' },
  quality: { icon: 'chart' },
};

/** Space screens should leave at the bottom so content isn't hidden behind the bar. */
export const PILL_TAB_BAR_SPACE = 110;

/**
 * Split pill navigation from the design: two dark pills with a raised violet assistant
 * button between them. The route named "assistant" (patients) or "copilot" (doctors) becomes
 * the centre button: violet, because it's the AI.
 */
export function PillTabBar({ state, descriptors, emitter, navigateToTab }: TabBarProps) {
  const { t } = useTranslation('home');
  const insets = useSafeAreaInsets();
  const routes = state.routes;
  const centreIndex = routes.findIndex((r) => r.name === 'assistant' || r.name === 'copilot');
  const left = routes.slice(0, centreIndex === -1 ? 2 : centreIndex);
  const right = centreIndex === -1 ? routes.slice(2) : routes.slice(centreIndex + 1);

  const go = (routeKey: string, focused: boolean) => {
    const event = emitter.emit({ type: 'tabPress', target: routeKey, canPreventDefault: true });
    if (!focused && !event.defaultPrevented) navigateToTab(routeKey);
  };

  const renderTab = (route: (typeof routes)[number]) => {
    const index = routes.indexOf(route);
    const focused = state.index === index;
    const title = descriptors[route.key]?.options.title ?? route.name;
    const icons = ICONS[route.name] ?? { icon: 'more' as IconName };
    return (
      <PressableScale
        key={route.key}
        onPress={() => go(route.key, focused)}
        accessibilityRole="tab"
        accessibilityState={{ selected: focused }}
        accessibilityLabel={title}
        testID={`tab-${route.name}`}
        pressedScale={0.9}
        style={{
          width: 52,
          height: 52,
          borderRadius: 26,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: focused ? '#FFFFFF' : 'transparent',
        }}
      >
        <Icon
          name={focused ? (icons.active ?? icons.icon) : icons.icon}
          size={21}
          color={focused ? colors.ink : 'rgba(255,255,255,0.72)'}
          strokeWidth={focused ? 2 : 1.8}
        />
      </PressableScale>
    );
  };

  const pill = {
    height: 64,
    borderRadius: 32,
    paddingHorizontal: 6,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    backgroundColor: 'rgba(19,26,43,0.94)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    shadowColor: '#0B1020',
    shadowOpacity: 0.28,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 10 },
    elevation: 12,
  };

  const centre = centreIndex === -1 ? undefined : routes[centreIndex];
  const centreFocused = centreIndex === state.index;

  return (
    <View
      accessibilityRole="tablist"
      style={{
        position: 'absolute',
        left: 18,
        right: 18,
        bottom: Math.max(insets.bottom, 12) + 8,
        height: 68,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
      }}
    >
      <View style={pill}>{left.map(renderTab)}</View>
      {centre ? (
        <PressableScale
          onPress={() => go(centre.key, centreFocused)}
          accessibilityRole="tab"
          accessibilityState={{ selected: centreFocused }}
          accessibilityLabel={descriptors[centre.key]?.options.title ?? t('assistantTab')}
          testID={`tab-${centre.name}`}
          pressedScale={0.9}
          style={[
            {
              width: 68,
              height: 68,
              borderRadius: 34,
              borderWidth: 4,
              borderColor: 'rgba(255,255,255,0.95)',
              backgroundColor: colors.violet,
              alignItems: 'center',
              justifyContent: 'center',
            },
            shadows.violet,
          ]}
        >
          <Icon name="sparkle" size={26} color="#FFFFFF" />
        </PressableScale>
      ) : null}
      <View style={pill}>{right.map(renderTab)}</View>
    </View>
  );
}
