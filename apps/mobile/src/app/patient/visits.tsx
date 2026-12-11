import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, RefreshControl, ScrollView, View } from 'react-native';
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

const open = (a: Appointment) => router.push({ pathname: '/visits/[id]', params: { id: a.id } });

export default function PatientVisits() {
  const { t } = useTranslation(['visits', 'common']);
  const insets = useSafeAreaInsets();
  const [scope, setScope] = useState<Scope>('upcoming');
  const list = useAppointments(scope);
  const book = () => router.push('/visits/book');

  const [next, ...later] = list.data ?? [];

  return (
    <View style={{ flex: 1 }}>
      <MeshBackground />
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={list.isRefetching} onRefresh={() => void list.refetch()} />}
        contentContainerStyle={{
          paddingTop: insets.top + 14,
          paddingBottom: insets.bottom + PILL_TAB_BAR_SPACE,
          paddingHorizontal: 18,
          gap: 18,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text variant="title" accessibilityRole="header">
            {t('title')}
          </Text>
          <IconButton icon="plus" label={t('bookVisit')} variant="dark" size={48} onPress={book} />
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

        {list.isPending ? (
          <ActivityIndicator color={colors.violet} style={{ marginTop: 40 }} />
        ) : list.isError ? (
          <EmptyNote
            title={t('loadError')}
            body={list.error.message}
            action={<Button title={t('common:tryAgain')} variant="secondary" size="md" onPress={() => list.refetch()} />}
          />
        ) : !next ? (
          scope === 'upcoming' ? (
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
          )
        ) : scope === 'upcoming' ? (
          <>
            <View style={{ gap: 10 }}>
              <SectionTitle>{t('next')}</SectionTitle>
              <VisitTicket appointment={next} onPress={() => open(next)} />
            </View>
            {later.length ? (
              <View style={{ gap: 10 }}>
                <SectionTitle>{t('later')}</SectionTitle>
                {later.map((a) => (
                  <VisitTicket key={a.id} appointment={a} onPress={() => open(a)} />
                ))}
              </View>
            ) : null}
          </>
        ) : (
          <View style={{ gap: 10 }}>
            {[next, ...later].map((a) => (
              <VisitTicket key={a.id} appointment={a} onPress={() => open(a)} />
            ))}
          </View>
        )}
      </ScrollView>
    </View>
  );
}
