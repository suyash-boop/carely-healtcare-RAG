import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, ScrollView, View } from 'react-native';

import { Icon } from '@/components/icons/icon';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { TextField } from '@/components/ui/text-field';
import { useDoctors } from '@/features/visits/api';
import type { DoctorCard } from '@/features/visits/api';
import { DoctorRow, EmptyNote, StackScreen } from '@/features/visits/components';
import { colors } from '@/theme/tokens';

const openDoctor = (d: DoctorCard) => router.push({ pathname: '/visits/book/[doctorId]', params: { doctorId: d.id } });

/** Step 1 of booking: pick a specialty (only ones with doctors) and a doctor. */
export default function ChooseDoctor() {
  const { t } = useTranslation(['visits', 'common']);
  const doctors = useDoctors();
  const [specialty, setSpecialty] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const specialties = useMemo(() => {
    const seen = new Map<string, string>();
    for (const d of doctors.data ?? []) seen.set(d.specialty, d.specialty_name);
    return [...seen.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [doctors.data]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (doctors.data ?? []).filter(
      (d) =>
        (!specialty || d.specialty === specialty) &&
        (!q || `${d.full_name} ${d.specialty_name} ${d.department ?? ''}`.toLowerCase().includes(q)),
    );
  }, [doctors.data, specialty, query]);

  return (
    <StackScreen title={t('bookVisit')} subtitle={t('chooseWho')}>
      <TextField
        label={t('search')}
        placeholder={t('searchPlaceholder')}
        value={query}
        onChangeText={setQuery}
        autoCorrect={false}
        returnKeyType="search"
        testID="booking-search"
        leading={<Icon name="search" size={19} color={colors.muted} />}
      />

      {specialties.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={{ marginHorizontal: -18 }}
          contentContainerStyle={{ gap: 8, paddingHorizontal: 18, paddingVertical: 4 }}
          accessibilityLabel={t('specialtyFilter')}
        >
          <Chip
            label={t('all')}
            size="md"
            tone={specialty === null ? 'week' : 'glass'}
            selected={specialty === null}
            onPress={() => setSpecialty(null)}
          />
          {specialties.map(([id, name]) => (
            <Chip
              key={id}
              label={name}
              size="md"
              tone={specialty === id ? 'week' : 'glass'}
              selected={specialty === id}
              onPress={() => setSpecialty(specialty === id ? null : id)}
            />
          ))}
        </ScrollView>
      ) : null}

      {doctors.isPending ? (
        <ActivityIndicator color={colors.violet} style={{ marginTop: 30 }} />
      ) : doctors.isError ? (
        <EmptyNote
          title={t('doctorsError')}
          body={doctors.error.message}
          action={<Button title={t('common:tryAgain')} variant="secondary" size="md" onPress={() => doctors.refetch()} />}
        />
      ) : shown.length === 0 ? (
        <EmptyNote
          title={t('noMatch')}
          body={query ? t('noMatchQuery') : t('noDoctors')}
        />
      ) : (
        <View style={{ gap: 12 }}>
          {shown.map((d) => (
            <DoctorRow
              key={d.id}
              doctor={d}
              onPress={openDoctor}
              testID={d.next_available_label ? 'doctor-row-available' : 'doctor-row-full'}
            />
          ))}
        </View>
      )}
    </StackScreen>
  );
}
