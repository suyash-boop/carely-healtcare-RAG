import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { memo, useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AllergyPill } from '@/components/health/allergy-pill';
import { Icon } from '@/components/icons/icon';
import { PILL_TAB_BAR_SPACE } from '@/components/navigation/pill-tab-bar';
import { Avatar } from '@/components/ui/avatar';
import { MeshBackground } from '@/components/ui/mesh-background';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { useMyPatients, type MyPatient } from '@/features/clinical/api';
import { ageSex } from '@/features/clinical/format';
import { EmptyNote, whenLabel12h } from '@/features/visits/components';
import { colors, fonts, shadows } from '@/theme/tokens';

export default function DoctorPatients() {
  const insets = useSafeAreaInsets();
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 250);
    return () => clearTimeout(t);
  }, [query]);
  const list = useMyPatients(debounced);

  return (
    <View style={{ flex: 1 }}>
      <MeshBackground variant="clinic" />
      <FlashList
        data={list.data ?? []}
        keyExtractor={(p) => p.patient.id}
        renderItem={({ item }) => (
          <View style={{ paddingHorizontal: 18, paddingBottom: 12 }}>
            <PatientRow item={item} />
          </View>
        )}
        ListHeaderComponent={
          <View style={{ gap: 16, paddingHorizontal: 18, paddingBottom: 16 }}>
            <View style={{ gap: 4 }}>
              <Text variant="title" accessibilityRole="header">
                Patients
              </Text>
              <Text variant="body" color={colors.muted}>
                Everyone who has booked with you.
              </Text>
            </View>
            <TextField
              label="Search"
              placeholder="Name"
              value={query}
              onChangeText={setQuery}
              autoCorrect={false}
              testID="patients-search"
              leading={<Icon name="search" size={18} color={colors.subtle} />}
            />
          </View>
        }
        ListEmptyComponent={
          <View style={{ paddingHorizontal: 18 }}>
            {list.isPending ? (
              <ActivityIndicator color={colors.blue} style={{ marginTop: 30 }} />
            ) : list.isError ? (
              <EmptyNote title="Couldn't load patients" body={list.error.message} />
            ) : (
              <EmptyNote
                title={debounced ? 'No one by that name' : 'No patients yet'}
                body={debounced ? 'Check the spelling, or search by first name.' : 'Patients appear here once they book a visit with you.'}
              />
            )}
          </View>
        }
        keyboardShouldPersistTaps="handled"
        refreshing={list.isRefetching}
        onRefresh={() => void list.refetch()}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: insets.top + 18, paddingBottom: insets.bottom + PILL_TAB_BAR_SPACE }}
      />
    </View>
  );
}

const PatientRow = memo(function PatientRow({ item }: { item: MyPatient }) {
  const p = item.patient;
  const when = item.next_visit_label
    ? `Next visit ${whenLabel12h(item.next_visit_label)}`
    : item.last_visit_label
      ? `Last visit ${whenLabel12h(item.last_visit_label)}`
      : null;
  return (
    <PressableScale
      onPress={() => router.push({ pathname: '/clinic/patient/[id]', params: { id: p.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${p.full_name}, ${ageSex(p)}${when ? `, ${when}` : ''}`}
      style={[{ backgroundColor: '#FFFFFF', borderRadius: 24, padding: 14, gap: 10 }, shadows.soft]}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Avatar name={p.full_name} size={48} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyMedium" style={{ fontFamily: fonts.semibold }} numberOfLines={1}>
            {p.full_name}
          </Text>
          <Text variant="caption" numberOfLines={1}>
            {[ageSex(p), p.conditions.slice(0, 2).join(', ')].filter(Boolean).join(', ')}
          </Text>
          {when ? (
            <Text variant="caption" color={item.next_visit_label ? colors['blue-deep'] : colors.subtle} numberOfLines={1}>
              {when}
            </Text>
          ) : null}
        </View>
        <Icon name="chevronRight" size={18} color={colors.subtle} />
      </View>
      <AllergyPill patient={p} compact />
    </PressableScale>
  );
});
