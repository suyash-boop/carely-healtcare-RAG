import { FlashList } from '@shopify/flash-list';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icons/icon';
import { CareMascot } from '@/components/mascot/care-mascot';
import { PILL_TAB_BAR_SPACE } from '@/components/navigation/pill-tab-bar';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { MeshBackground } from '@/components/ui/mesh-background';
import { Text } from '@/components/ui/text';
import { MiniSegment } from '@/features/onboarding/list-parts';
import { useAppointments, type Appointment } from '@/features/visits/api';
import { EmptyNote, SectionTitle, VisitTicket } from '@/features/visits/components';
import { colors } from '@/theme/tokens';

type Scope = 'upcoming' | 'past';

/** One row of the list: a section title or a visit. */
type Row = { kind: 'title'; key: string; title: string } | { kind: 'visit'; key: string; appointment: Appointment };

const open = (a: Appointment) => router.push({ pathname: '/visits/[id]', params: { id: a.id } });

export default function PatientVisits() {
  const { t } = useTranslation(['visits', 'common']);
  const insets = useSafeAreaInsets();
  const [scope, setScope] = useState<Scope>('upcoming');
  const list = useAppointments(scope);
  const book = () => router.push('/visits/book');

  // Upcoming visits: the next one on its own, then the rest under "Later". Past: one list.
  const rows = useMemo<Row[]>(() => {
    const all = list.data ?? [];
    const visit = (a: Appointment): Row => ({ kind: 'visit', key: a.id, appointment: a });
    if (!all.length) return [];
    if (scope === 'past') return all.map(visit);
    const [next, ...later] = all;
    return [
      { kind: 'title', key: 'next', title: t('next') },
      visit(next!),
      ...(later.length ? [{ kind: 'title', key: 'later', title: t('later') } as Row, ...later.map(visit)] : []),
    ];
  }, [list.data, scope, t]);

  const header = (
    <View style={{ gap: 18, paddingBottom: 18 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text variant="title" accessibilityRole="header">
          {t('title')}
        </Text>
        <IconButton icon="plus" label={t('bookVisit')} variant="dark" size={48} onPress={book} testID="visits-book" />
      </View>

      <MiniSegment
        label={t('show')}
        value={scope}
        onChange={setScope}
        options={[
          { value: 'upcoming', label: t('upcoming') },
          { value: 'past', label: t('pastAndCancelled') },
        ]}
      />
    </View>
  );

  const empty = list.isPending ? (
    <ActivityIndicator color={colors.violet} style={{ marginTop: 40 }} />
  ) : list.isError ? (
    <EmptyNote
      title={t('loadError')}
      body={list.error.message}
      action={<Button title={t('common:tryAgain')} variant="secondary" size="md" onPress={() => list.refetch()} />}
    />
  ) : scope === 'upcoming' ? (
    <View style={{ alignItems: 'center', gap: 6, paddingTop: 12 }}>
      <CareMascot size={120} />
      <EmptyNote
        title={t('noneBooked')}
        body={t('noneBookedBody')}
        action={
          <Button
            title={t('bookVisit')}
            onPress={book}
            icon={<Icon name="calendar" size={18} color="#FFFFFF" />}
            style={{ marginTop: 10 }}
          />
        }
      />
    </View>
  ) : (
    <EmptyNote title={t('nothingYet')} body={t('nothingYetBody')} />
  );

  return (
    <View style={{ flex: 1 }}>
      <MeshBackground />
      <FlashList
        data={rows}
        keyExtractor={(r) => r.key}
        getItemType={(r) => r.kind}
        renderItem={({ item }) =>
          item.kind === 'title' ? (
            <View style={{ paddingHorizontal: 18, paddingBottom: 10, paddingTop: item.key === 'next' ? 0 : 8 }}>
              <SectionTitle>{item.title}</SectionTitle>
            </View>
          ) : (
            <View style={{ paddingHorizontal: 18, paddingBottom: 10 }}>
              <VisitTicket appointment={item.appointment} onPress={open} testID="visit-ticket" />
            </View>
          )
        }
        ListHeaderComponent={header}
        ListHeaderComponentStyle={{ paddingHorizontal: 18 }}
        ListEmptyComponent={<View style={{ paddingHorizontal: 18 }}>{empty}</View>}
        refreshing={list.isRefetching}
        onRefresh={() => void list.refetch()}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: insets.top + 14, paddingBottom: insets.bottom + PILL_TAB_BAR_SPACE }}
      />
    </View>
  );
}
