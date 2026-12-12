import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { Icon } from '@/components/icons/icon';
import { IconButton } from '@/components/ui/icon-button';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { colors, shadows } from '@/theme/tokens';

/** A text field with an add button, for typing something that isn't in the suggestions. */
export function AddField({ label, placeholder, onAdd }: { label: string; placeholder: string; onAdd: (value: string) => void }) {
  const { t } = useTranslation('onboarding');
  const [value, setValue] = useState('');
  const add = () => {
    const v = value.trim();
    if (!v) return;
    onAdd(v);
    setValue('');
  };
  return (
    <TextField
      label={label}
      placeholder={placeholder}
      value={value}
      onChangeText={setValue}
      returnKeyType="done"
      onSubmitEditing={add}
      trailing={<IconButton icon="plus" label={t('addItem', { name: value || label })} variant="dark" size={36} iconSize={16} onPress={add} />}
    />
  );
}

/**
 * Quick-add pills. Already-added ones show a tick and tap again to remove. `labelOf` gives the
 * text to show for an item when it differs from the value saved (e.g. a translation).
 */
export function Suggestions({
  title,
  items,
  isAdded,
  onToggle,
  labelOf = (item) => item,
}: {
  title?: string;
  items: string[];
  isAdded: (item: string) => boolean;
  onToggle: (item: string) => void;
  labelOf?: (item: string) => string;
}) {
  return (
    <View style={{ gap: 8 }}>
      {title ? <Text variant="label">{title}</Text> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {items.map((item) => {
          const added = isAdded(item);
          return (
            <PressableScale
              key={item}
              onPress={() => onToggle(item)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: added }}
              accessibilityLabel={labelOf(item)}
              hitSlop={{ top: 2, bottom: 2 }}
              style={{
                minHeight: 40,
                paddingHorizontal: 14,
                borderRadius: 20,
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                backgroundColor: added ? colors['violet-soft'] : 'rgba(255,255,255,0.85)',
                borderWidth: 1,
                borderColor: added ? colors.violet : colors.line,
              }}
            >
              <Icon name={added ? 'check' : 'plus'} size={14} color={added ? colors['violet-deep'] : colors.muted} strokeWidth={2.4} />
              <Text variant="bodyMedium" color={added ? colors['violet-deep'] : colors.ink} style={{ fontSize: 14 }}>
                {labelOf(item)}
              </Text>
            </PressableScale>
          );
        })}
      </View>
    </View>
  );
}

/** A white card for one added item, with a remove button and room for extra controls. */
export function ItemCard({
  title,
  subtitle,
  onRemove,
  children,
}: {
  title: string;
  subtitle?: string;
  onRemove: () => void;
  children?: ReactNode;
}) {
  const { t } = useTranslation('onboarding');
  return (
    <View style={[{ backgroundColor: 'rgba(255,255,255,0.95)', borderRadius: 20, padding: 14, gap: 12 }, shadows.soft]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="subheading">{title}</Text>
          {subtitle ? <Text variant="caption">{subtitle}</Text> : null}
        </View>
        <IconButton icon="close" label={t('removeItem', { name: title })} variant="soft" size={36} iconSize={15} onPress={onRemove} />
      </View>
      {children}
    </View>
  );
}

/** Small two-or-more option switcher inside a card ("Current" / "Past"). */
export function MiniSegment<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <PressableScale
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            accessibilityLabel={`${label}: ${o.label}`}
            hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
            style={{
              minHeight: 36,
              paddingHorizontal: 12,
              borderRadius: 18,
              justifyContent: 'center',
              backgroundColor: on ? colors.ink : '#F2F4F7',
            }}
          >
            <Text variant="label" color={on ? '#FFFFFF' : colors['ink-soft']}>
              {o.label}
            </Text>
          </PressableScale>
        );
      })}
    </View>
  );
}

/**
 * Quick-add items are saved in English, whatever language the screen is in, so doctors and
 * the assistant's safety checks read the same words. `value` is what to save for a key;
 * `labelOf` turns a saved value back into the text to show (or the value itself, for things
 * the patient typed).
 */
export function savedInEnglish<K extends string>(english: Record<K, string>, label: (key: K) => string) {
  const keys = Object.keys(english) as K[];
  const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
  return {
    keys,
    value: (key: K) => english[key],
    labelOf: (saved: string) => {
      const key = keys.find((k) => same(english[k], saved));
      if (!key) return saved;
      const shown = label(key);
      return same(shown, saved) ? saved : shown; // in English, show exactly what was saved
    },
  };
}
