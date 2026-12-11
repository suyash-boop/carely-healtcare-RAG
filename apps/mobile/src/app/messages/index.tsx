import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, RefreshControl, ScrollView, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icons/icon';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { MeshBackground } from '@/components/ui/mesh-background';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { useContacts, useSide, useStartThread, useThreads, type Contact } from '@/features/messages/api';
import { ContactRow, EmptyState, ThreadRow } from '@/features/messages/components';
import { ErrorNote } from '@/features/visits/components';
import { colors, fonts, shadows } from '@/theme/tokens';

const open = (id: string) => router.push({ pathname: '/messages/[id]', params: { id } });

export default function MessagesList() {
  const { t } = useTranslation(['messages', 'common']);
  const insets = useSafeAreaInsets();
  const side = useSide();
  const threads = useThreads();
  const [composing, setComposing] = useState(false);
  const unread = threads.data?.filter((th) => th.unread).length ?? 0;
  const back = () => (router.canGoBack() ? router.back() : router.replace(side === 'doctor' ? '/doctor/copilot' : '/patient/home'));

  return (
    <View style={{ flex: 1 }}>
      <MeshBackground variant={side === 'doctor' ? 'clinic' : 'patient'} />
      <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <IconButton icon="back" label={t('common:back')} size={44} onPress={back} />
        <View style={{ flex: 1 }}>
          <Text variant="subheading" accessibilityRole="header">
            {t('title')}
          </Text>
          <Text variant="caption" numberOfLines={1}>
            {side === 'doctor' ? t('subtitleDoctor') : t('subtitlePatient')}
          </Text>
        </View>
        <IconButton icon="plus" label={t('newMessage')} size={44} onPress={() => setComposing(true)} />
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={threads.isRefetching} onRefresh={() => void threads.refetch()} />}
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: insets.bottom + 28, gap: 10 }}
      >
        <Hero side={side} unread={unread} onNew={() => setComposing(true)} />

        {threads.isPending ? (
          <ActivityIndicator color={colors.blue} style={{ marginTop: 32 }} />
        ) : threads.isError ? (
          <View style={{ gap: 10, marginTop: 8 }}>
            <ErrorNote message={`${t('loadError')}. ${threads.error.message}`} />
            <Button title={t('common:tryAgain')} variant="secondary" size="md" onPress={() => void threads.refetch()} />
          </View>
        ) : threads.data.length === 0 ? (
          <EmptyState
            title={t('emptyTitle')}
            body={side === 'doctor' ? t('emptyBodyDoctor') : t('emptyBodyPatient')}
            action={
              <Button
                title={side === 'doctor' ? t('messageAPatient') : t('messageADoctor')}
                size="md"
                icon={<Icon name="chat" size={17} color="#FFFFFF" />}
                onPress={() => setComposing(true)}
              />
            }
          />
        ) : (
          <>
            <Text variant="label" color={colors.subtle} style={{ marginTop: 8, marginLeft: 4, fontFamily: fonts.semibold }}>
              {t('conversations')}
            </Text>
            {threads.data.map((th, i) => (
              <Animated.View key={th.id} entering={FadeInDown.delay(Math.min(i, 8) * 40).duration(240)}>
                <ThreadRow thread={th} side={side} onPress={() => open(th.id)} />
              </Animated.View>
            ))}
          </>
        )}
      </ScrollView>

      <NewMessageSheet visible={composing} side={side} onClose={() => setComposing(false)} />
    </View>
  );
}

/** A bright card on top: who you can talk to, how many are waiting, and "New message". */
function Hero({ side, unread, onNew }: { side: 'patient' | 'doctor'; unread: number; onNew: () => void }) {
  const { t } = useTranslation('messages');
  const contacts = useContacts();
  const faces = contacts.data?.slice(0, 4) ?? [];
  return (
    <View style={[{ borderRadius: 28, overflow: 'hidden' }, shadows.card]}>
      <LinearGradient
        colors={side === 'doctor' ? ['#E3EDFF', '#D9F3E8'] : ['#DCEBFF', '#E8E1FF', '#FFE6EF']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ padding: 18, gap: 14 }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1, gap: 4 }}>
            <Text variant="heading">{side === 'doctor' ? t('heroTitleDoctor') : t('heroTitlePatient')}</Text>
            <Text variant="caption" color={colors['ink-soft']}>
              {side === 'doctor' ? t('heroBodyDoctor') : t('heroBodyPatient')}
            </Text>
          </View>
          {faces.length ? <Faces people={faces} /> : null}
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              gap: 6,
              height: 32,
              paddingHorizontal: 12,
              borderRadius: 16,
              backgroundColor: 'rgba(255,255,255,0.7)',
              borderWidth: 1,
              borderColor: 'rgba(255,255,255,0.95)',
            }}
          >
            <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: unread ? colors.pink : colors.mint }} />
            <Text variant="label" color={colors['ink-soft']} style={{ fontFamily: fonts.semibold, fontSize: 12.5 }}>
              {unread ? t('unreadCount', { count: unread }) : t('allCaughtUp')}
            </Text>
          </View>
          <View style={{ flex: 1 }} />
          <PressableScale
            onPress={onNew}
            accessibilityRole="button"
            accessibilityLabel={t('newMessage')}
            style={[
              { flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingHorizontal: 18, borderRadius: 22, backgroundColor: colors.ink },
              shadows.raised,
            ]}
          >
            <Icon name="chat" size={17} color="#FFFFFF" strokeWidth={2} />
            <Text variant="label" color="#FFFFFF" style={{ fontFamily: fonts.semibold }}>
              {t('newMessage')}
            </Text>
          </PressableScale>
        </View>
      </LinearGradient>
    </View>
  );
}

/** Overlapping avatars of the people you can message. */
function Faces({ people }: { people: Contact[] }) {
  return (
    <View style={{ flexDirection: 'row' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {people.map((p, i) => (
        <View key={p.id} style={{ marginLeft: i === 0 ? 0 : -12, zIndex: people.length - i }}>
          <Avatar name={p.name} size={38} />
        </View>
      ))}
    </View>
  );
}

function NewMessageSheet({ visible, side, onClose }: { visible: boolean; side: 'patient' | 'doctor'; onClose: () => void }) {
  const { t } = useTranslation(['messages', 'common']);
  const contacts = useContacts(visible);
  const start = useStartThread();
  const busyId = start.isPending && start.variables ? Object.values(start.variables)[0] : null;

  const choose = (c: Contact) => {
    if (c.thread_id) {
      onClose();
      open(c.thread_id);
      return;
    }
    start.mutate(side === 'doctor' ? { patient_id: c.id } : { practitioner_id: c.id }, {
      onSuccess: (thread) => {
        onClose();
        open(thread.id);
      },
    });
  };

  return (
    <Sheet visible={visible} onClose={onClose} title={side === 'doctor' ? t('messageAPatient') : t('messageADoctor')}>
      {contacts.isPending ? (
        <ActivityIndicator color={colors.blue} style={{ marginVertical: 18 }} />
      ) : contacts.isError ? (
        <ErrorNote message={contacts.error.message} />
      ) : contacts.data.length === 0 ? (
        <View style={{ gap: 12, paddingBottom: 4 }}>
          <Text variant="body" color={colors.muted}>
            {side === 'doctor' ? t('noContactsDoctor') : t('noContactsPatient')}
          </Text>
          {side === 'patient' ? (
            <Button
              title={t('bookVisit')}
              size="md"
              icon={<Icon name="calendar" size={16} color="#FFFFFF" />}
              onPress={() => {
                onClose();
                router.push('/visits/book');
              }}
            />
          ) : null}
        </View>
      ) : (
        <ScrollView style={{ maxHeight: 440 }} contentContainerStyle={{ gap: 8 }}>
          {contacts.data.map((c) => (
            <ContactRow
              key={c.id}
              contact={c}
              busy={busyId === c.id}
              onPress={() => choose(c)}
            />
          ))}
        </ScrollView>
      )}
      <ErrorNote message={start.error?.message} />
    </Sheet>
  );
}
