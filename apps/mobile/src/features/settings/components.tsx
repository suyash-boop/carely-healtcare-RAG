import { LinearGradient } from 'expo-linear-gradient';
import { Children, Fragment, type ReactNode } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/icons/icon';
import { PILL_TAB_BAR_SPACE } from '@/components/navigation/pill-tab-bar';
import { Avatar } from '@/components/ui/avatar';
import { GlassCard } from '@/components/ui/card';
import { MeshBackground } from '@/components/ui/mesh-background';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { colors, fonts, gradients, shadows } from '@/theme/tokens';

/* --- Colour tiles ----------------------------------------------------------------------- */

/** Duotone tile colours. Violet is only for AI things; red only for emergencies and closing. */
export const TONES = {
  blue: { from: '#EAF2FF', to: '#CADDFF', ink: '#2459C2' },
  sky: { from: '#E6F6FF', to: '#C2E5FA', ink: '#17668F' },
  mint: { from: '#E7F8EF', to: '#C3EDD7', ink: '#146B45' },
  teal: { from: '#E3F7F5', to: '#BDE8E3', ink: '#0F6B66' },
  peach: { from: '#FFF1E7', to: '#FFD6BD', ink: '#A6461A' },
  amber: { from: '#FFF7E0', to: '#FFE3A1', ink: '#8A5A00' },
  rose: { from: '#FFEDF3', to: '#FFCADC', ink: '#A3255A' },
  violet: { from: '#F0ECFF', to: '#D8CEFF', ink: '#5B3FD6' },
  red: { from: '#FFEBEE', to: '#FCCAD2', ink: '#B32A3C' },
  slate: { from: '#F3F5F8', to: '#DEE3EB', ink: '#4A5163' },
} as const;

export type Tone = keyof typeof TONES;

export function IconTile({ icon, tone, size = 38 }: { icon: IconName; tone: Tone; size?: number }) {
  const t = TONES[tone];
  return (
    <LinearGradient
      colors={[t.from, t.to]}
      start={{ x: 0.1, y: 0 }}
      end={{ x: 0.9, y: 1 }}
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.32,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.8)',
      }}
    >
      <Icon name={icon} size={Math.round(size * 0.5)} color={t.ink} strokeWidth={2} />
    </LinearGradient>
  );
}

/* --- Screen frame ----------------------------------------------------------------------- */

/** Mesh background, a big title, and a scroll area that clears the floating tab bar. */
export function SettingsFrame({
  title,
  subtitle,
  variant = 'patient',
  refreshing,
  onRefresh,
  children,
}: {
  title: string;
  subtitle?: string;
  variant?: 'patient' | 'clinic';
  refreshing?: boolean;
  onRefresh?: () => void;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flex: 1 }}>
      <MeshBackground variant={variant} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        refreshControl={onRefresh ? <RefreshControl refreshing={refreshing ?? false} onRefresh={onRefresh} /> : undefined}
        contentContainerStyle={{
          paddingTop: insets.top + 18,
          paddingHorizontal: 18,
          paddingBottom: insets.bottom + PILL_TAB_BAR_SPACE,
          gap: 14,
        }}
      >
        <View style={{ gap: 4, marginBottom: 4 }}>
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
      </ScrollView>
    </View>
  );
}

/* --- Sections and grouped lists --------------------------------------------------------- */

export function SectionHeader({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 10, marginHorizontal: 6 }}>
      <Text
        accessibilityRole="header"
        style={{ fontFamily: fonts.semibold, fontSize: 12.5, letterSpacing: 0.7, textTransform: 'uppercase', color: colors.subtle }}
      >
        {title}
      </Text>
      {right}
    </View>
  );
}

/** Frosted card holding rows, with hairlines between them (inset past the icon tiles). */
export function GroupCard({ children }: { children: ReactNode }) {
  const rows = Children.toArray(children).filter(Boolean);
  return (
    <GlassCard radius={22} padding={0}>
      {rows.map((row, i) => (
        <Fragment key={i}>
          {i > 0 ? <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(14,19,32,0.1)', marginLeft: 66 }} /> : null}
          {row}
        </Fragment>
      ))}
    </GlassCard>
  );
}

type RowProps = {
  icon: IconName;
  tone: Tone;
  title: string;
  subtitle?: string | null;
  /** Short text on the right, before the chevron. */
  value?: string | null;
  onPress?: () => void;
  /** Red title, for closing the account. */
  destructive?: boolean;
  loading?: boolean;
  /** Replaces the chevron. */
  trailing?: ReactNode;
  accessibilityHint?: string;
  subtitleLines?: number;
  testID?: string;
};

/** One line of a grouped card: icon tile, title, a value or subtitle, and a chevron. */
export function SettingsRow({
  icon,
  tone,
  title,
  subtitle,
  value,
  onPress,
  destructive,
  loading,
  trailing,
  accessibilityHint,
  subtitleLines = 2,
  testID,
}: RowProps) {
  const body = (
    <>
      <IconTile icon={icon} tone={tone} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyMedium" color={destructive ? colors.urgent : colors.ink} style={{ fontFamily: fonts.semibold }}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="caption" color={colors.muted} numberOfLines={subtitleLines}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {value ? (
        <Text variant="label" color={colors.subtle} numberOfLines={1} style={{ maxWidth: '40%' }}>
          {value}
        </Text>
      ) : null}
      {loading ? (
        <ActivityIndicator color={TONES[tone].ink} />
      ) : (
        (trailing ?? (onPress ? <Icon name="chevronRight" size={18} color={colors.subtle} strokeWidth={2.2} /> : null))
      )}
    </>
  );
  const style = { minHeight: 62, paddingHorizontal: 14, paddingVertical: 11, flexDirection: 'row' as const, alignItems: 'center' as const, gap: 12 };
  if (!onPress) {
    return (
      <View style={style} accessible accessibilityLabel={[title, subtitle, value].filter(Boolean).join(', ')}>
        {body}
      </View>
    );
  }
  return (
    <PressableScale
      onPress={onPress}
      disabled={loading}
      pressedScale={0.98}
      accessibilityRole="button"
      accessibilityLabel={[title, value, subtitle].filter(Boolean).join(', ')}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ busy: loading, disabled: loading }}
      testID={testID}
      style={style}
    >
      {body}
    </PressableScale>
  );
}

/** A switch drawn in the app's style. Mint for ordinary choices, violet for AI ones. */
export function Toggle({ on, accent = 'mint', disabled }: { on: boolean; accent?: 'mint' | 'violet'; disabled?: boolean }) {
  const fill = accent === 'violet' ? gradients.violet : (['#3CCB93', colors.mint] as const);
  return (
    <View
      // Decorative: the row around it is the switch screen readers announce.
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: 50, height: 30, borderRadius: 15, opacity: disabled ? 0.45 : 1 }}
    >
      {on ? (
        <LinearGradient colors={fill} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { borderRadius: 15 }]} />
      ) : (
        <View style={[StyleSheet.absoluteFill, { borderRadius: 15, backgroundColor: '#D5DAE3' }]} />
      )}
      <View
        style={[
          { position: 'absolute', top: 3, left: on ? 23 : 3, width: 24, height: 24, borderRadius: 12, backgroundColor: '#FFFFFF' },
          shadows.soft,
        ]}
      />
    </View>
  );
}

type SwitchRowProps = {
  icon: IconName;
  tone: Tone;
  title: string;
  subtitle?: string | null;
  value: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  accent?: 'mint' | 'violet';
  subtitleLines?: number;
};

export function SwitchRow({ icon, tone, title, subtitle, value, onChange, disabled, accent, subtitleLines = 4 }: SwitchRowProps) {
  return (
    <PressableScale
      onPress={() => onChange(!value)}
      disabled={disabled}
      pressedScale={0.98}
      accessibilityRole="switch"
      accessibilityLabel={title}
      accessibilityHint={subtitle ?? undefined}
      accessibilityState={{ checked: value, disabled: disabled ?? false }}
      style={{ minHeight: 62, paddingHorizontal: 14, paddingVertical: 11, flexDirection: 'row', alignItems: 'center', gap: 12 }}
    >
      <IconTile icon={icon} tone={tone} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyMedium" style={{ fontFamily: fonts.semibold }}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="caption" color={colors.muted} numberOfLines={subtitleLines}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      <Toggle on={value} accent={accent} disabled={disabled} />
    </PressableScale>
  );
}

/** A loose block inside a grouped card (chips, bars, buttons) under an icon + title header. */
export function BlockRow({
  icon,
  tone,
  title,
  subtitle,
  right,
  children,
}: {
  icon: IconName;
  tone: Tone;
  title: string;
  subtitle?: string | null;
  right?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <View style={{ paddingHorizontal: 14, paddingVertical: 12, gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <IconTile icon={icon} tone={tone} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyMedium" style={{ fontFamily: fonts.semibold }}>
            {title}
          </Text>
          {subtitle ? (
            <Text variant="caption" color={colors.muted}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {right}
      </View>
      {children}
    </View>
  );
}

/** Loading or error placeholder inside a grouped card. */
export function RowStatus({ loading, error, onRetry, retryLabel }: { loading?: boolean; error?: string | null; onRetry?: () => void; retryLabel?: string }) {
  if (loading) {
    return (
      <View style={{ minHeight: 62, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={colors.subtle} />
      </View>
    );
  }
  if (!error) return null;
  return (
    <View style={{ padding: 14, gap: 8 }} accessibilityLiveRegion="polite">
      <Text variant="label" color={colors.urgent}>
        {error}
      </Text>
      {onRetry ? (
        <PressableScale onPress={onRetry} accessibilityRole="button" style={{ alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' }}>
          <Text variant="label" color={colors.ink} style={{ fontFamily: fonts.semibold }}>
            {retryLabel}
          </Text>
        </PressableScale>
      ) : null}
    </View>
  );
}

/** A one-line note under a card, with a small icon. */
export function Note({ icon = 'info', children, color = colors.subtle }: { icon?: IconName; children: ReactNode; color?: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginHorizontal: 8 }}>
      <View style={{ paddingTop: 1 }}>
        <Icon name={icon} size={14} color={color} strokeWidth={2} />
      </View>
      <Text variant="caption" color={color} style={{ flex: 1 }}>
        {children}
      </Text>
    </View>
  );
}

/** A short green "Saved" or red error line that screen readers announce. */
export function SaveStatus({ saved, error, savedLabel }: { saved?: boolean; error?: string | null; savedLabel: string }) {
  if (error) {
    return (
      <View accessibilityLiveRegion="polite" style={{ marginHorizontal: 8 }}>
        <Text variant="caption" color={colors.urgent}>
          {error}
        </Text>
      </View>
    );
  }
  if (!saved) return null;
  return (
    <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginHorizontal: 8 }}>
      <Icon name="check" size={14} color={colors['mint-deep']} strokeWidth={2.6} />
      <Text variant="caption" color={colors['mint-deep']}>
        {savedLabel}
      </Text>
    </View>
  );
}

/* --- Profile header --------------------------------------------------------------------- */

/** A glassy chip for the profile card. */
export function ProfileFact({ icon, label, tint }: { icon?: IconName; label: string; tint?: string }) {
  return (
    <View
      style={{
        height: 30,
        paddingHorizontal: 11,
        borderRadius: 15,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 5,
        backgroundColor: 'rgba(255,255,255,0.72)',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.95)',
      }}
    >
      {icon ? <Icon name={icon} size={13} color={tint ?? colors['ink-soft']} strokeWidth={2.2} /> : null}
      <Text variant="label" color={tint ?? colors['ink-soft']} style={{ fontFamily: fonts.semibold, fontSize: 12.5 }}>
        {label}
      </Text>
    </View>
  );
}

const PROFILE_WASH = {
  patient: ['#D6E7FF', '#DDF4E8', '#FFEBD3'],
  clinic: ['#D3E3FB', '#DCEFF7', '#DDF3EA'],
} as const;

/** Soft gradient card with the person's avatar, name, details and an optional action. */
export function ProfileCard({
  name,
  headline,
  email,
  facts,
  badge,
  action,
  variant = 'patient',
  children,
}: {
  name: string;
  headline?: string | null;
  email?: string | null;
  facts?: ReactNode;
  badge?: ReactNode;
  action?: { label: string; onPress: () => void; hint?: string };
  variant?: 'patient' | 'clinic';
  children?: ReactNode;
}) {
  return (
    <View style={[{ borderRadius: 28 }, shadows.card]}>
      <View style={{ borderRadius: 28, overflow: 'hidden' }}>
        <LinearGradient colors={PROFILE_WASH[variant]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
        {/* Soft light blobs for a glassy depth. */}
        <View
          pointerEvents="none"
          style={{ position: 'absolute', width: 180, height: 180, borderRadius: 90, right: -50, top: -70, backgroundColor: 'rgba(255,255,255,0.45)' }}
        />
        <View
          pointerEvents="none"
          style={{ position: 'absolute', width: 120, height: 120, borderRadius: 60, left: -40, bottom: -60, backgroundColor: 'rgba(255,255,255,0.35)' }}
        />
        <View style={{ padding: 18, gap: 14, borderRadius: 28, borderWidth: 1, borderColor: 'rgba(255,255,255,0.85)' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <Avatar name={name} size={68} />
            <View style={{ flex: 1, gap: 3 }}>
              <Text variant="heading" numberOfLines={2}>
                {name}
              </Text>
              {headline ? (
                <Text variant="label" color={colors['ink-soft']} numberOfLines={2}>
                  {headline}
                </Text>
              ) : null}
              {email ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                  <Icon name="mail" size={13} color={colors.subtle} strokeWidth={2} />
                  <Text variant="caption" color={colors.subtle} numberOfLines={1} style={{ flexShrink: 1 }}>
                    {email}
                  </Text>
                </View>
              ) : null}
            </View>
            {badge}
          </View>
          {facts ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{facts}</View> : null}
          {children}
          {action ? (
            <PressableScale
              onPress={action.onPress}
              accessibilityRole="button"
              accessibilityLabel={action.label}
              accessibilityHint={action.hint}
              style={[
                {
                  minHeight: 44,
                  borderRadius: 22,
                  backgroundColor: 'rgba(255,255,255,0.9)',
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                },
                shadows.soft,
              ]}
            >
              <Icon name="user" size={16} color={colors.ink} strokeWidth={2} />
              <Text variant="bodyMedium" style={{ fontFamily: fonts.semibold }}>
                {action.label}
              </Text>
            </PressableScale>
          ) : null}
        </View>
      </View>
    </View>
  );
}

/* --- Explanation sheet ------------------------------------------------------------------ */

export type ExplainPoint = { icon: IconName; tone: Tone; title: string; body: string };

/** A bottom sheet that explains something in a few short, illustrated points. */
export function ExplainSheet({
  visible,
  onClose,
  title,
  intro,
  points,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  intro?: string;
  points: ExplainPoint[];
}) {
  return (
    <Sheet visible={visible} onClose={onClose} title={title}>
      <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ gap: 14, paddingBottom: 6 }} showsVerticalScrollIndicator={false}>
        {intro ? (
          <Text variant="body" color={colors.muted}>
            {intro}
          </Text>
        ) : null}
        {points.map((p) => (
          <View key={p.title} style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
            <IconTile icon={p.icon} tone={p.tone} size={36} />
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="subheading">{p.title}</Text>
              <Text variant="body" color={colors.muted}>
                {p.body}
              </Text>
            </View>
          </View>
        ))}
      </ScrollView>
    </Sheet>
  );
}

/* --- Buttons ---------------------------------------------------------------------------- */

/** Red gradient button for the one destructive action (closing an account). */
export function DangerButton({
  title,
  onPress,
  disabled,
  loading,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
}) {
  const inactive = disabled || loading;
  return (
    <PressableScale
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: inactive, busy: loading }}
      style={{ height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', opacity: inactive ? 0.45 : 1 }}
    >
      <LinearGradient colors={gradients.emergency} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { borderRadius: 27 }]} />
      {loading ? (
        <ActivityIndicator color="#FFFFFF" />
      ) : (
        <Text variant="bodyMedium" color="#FFFFFF" style={{ fontFamily: fonts.semibold, fontSize: 16 }}>
          {title}
        </Text>
      )}
    </PressableScale>
  );
}
