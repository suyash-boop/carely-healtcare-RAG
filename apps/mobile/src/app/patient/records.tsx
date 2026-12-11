import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Linking, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MedicineArt } from '@/components/health/medicine-art';
import { Icon } from '@/components/icons/icon';
import { PILL_TAB_BAR_SPACE } from '@/components/navigation/pill-tab-bar';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { MeshBackground } from '@/components/ui/mesh-background';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Text } from '@/components/ui/text';
import {
  absoluteUrl,
  documentUrl,
  recordKeys,
  useMyLabs,
  useMyMedicines,
  useMyPrescriptions,
  useMyReports,
  type MedicineOnList,
} from '@/features/clinical/api';
import { LabRow, PrescriptionCard } from '@/features/clinical/components';
import { dosingLine, fileSize } from '@/features/clinical/format';
import { pickAndUpload } from '@/features/documents/upload';
import { EmptyNote, ErrorNote } from '@/features/visits/components';
import { colors, fonts, shadows } from '@/theme/tokens';

type Tab = 'medicines' | 'prescriptions' | 'results' | 'reports';

const TABS: Tab[] = ['medicines', 'prescriptions', 'results', 'reports'];

export default function PatientRecords() {
  const { t } = useTranslation(['records', 'common']);
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>('medicines');
  const medicines = useMyMedicines();
  const prescriptions = useMyPrescriptions();
  const labs = useMyLabs();
  const reports = useMyReports();
  const active = { medicines, prescriptions, results: labs, reports }[tab];

  const counts: Record<Tab, number | undefined> = {
    medicines: medicines.data?.length,
    prescriptions: prescriptions.data?.length,
    results: labs.data?.length,
    reports: reports.data?.length,
  };

  return (
    <View style={{ flex: 1 }}>
      <MeshBackground />
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={<RefreshControl refreshing={active.isRefetching} onRefresh={() => void active.refetch()} />}
        contentContainerStyle={{
          paddingTop: insets.top + 14,
          paddingBottom: insets.bottom + PILL_TAB_BAR_SPACE,
          paddingHorizontal: 18,
          gap: 18,
        }}
      >
        <View style={{ gap: 4 }}>
          <Text variant="title" accessibilityRole="header">
            {t('title')}
          </Text>
          <Text variant="body" color={colors.muted}>
            {t('subtitle')}
          </Text>
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -18 }} contentContainerStyle={{ gap: 8, paddingHorizontal: 18 }}>
          {TABS.map((value) => {
            const on = value === tab;
            const n = counts[value];
            const label = t(`tabs.${value}`);
            return (
              <PressableScale
                key={value}
                onPress={() => setTab(value)}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${label}${n != null ? `, ${n}` : ''}`}
                style={[
                  { height: 40, paddingHorizontal: 15, borderRadius: 20, flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: on ? colors.ink : 'rgba(255,255,255,0.85)' },
                  on ? shadows.raised : null,
                ]}
              >
                <Text variant="label" color={on ? '#FFFFFF' : colors.ink} style={{ fontFamily: fonts.semibold }}>
                  {label}
                </Text>
                {n ? (
                  <Text variant="caption" color={on ? 'rgba(255,255,255,0.7)' : colors.subtle} style={{ fontFamily: fonts.semibold }}>
                    {n}
                  </Text>
                ) : null}
              </PressableScale>
            );
          })}
        </ScrollView>

        {active.isPending ? (
          <ActivityIndicator color={colors.violet} style={{ marginTop: 30 }} />
        ) : active.isError ? (
          <EmptyNote
            title={t('loadFailed')}
            body={active.error.message}
            action={<Button title={t('common:tryAgain')} variant="secondary" size="md" onPress={() => active.refetch()} />}
          />
        ) : tab === 'medicines' ? (
          <MedicinesList items={medicines.data ?? []} />
        ) : tab === 'prescriptions' ? (
          (prescriptions.data ?? []).length ? (
            prescriptions.data!.map((rx) => <PrescriptionCard key={rx.id} rx={rx} />)
          ) : (
            <EmptyNote title={t('noPrescriptions')} body={t('noPrescriptionsBody')} />
          )
        ) : tab === 'results' ? (
          <Results />
        ) : (
          <Reports />
        )}
      </ScrollView>
    </View>
  );
}

function MedicinesList({ items }: { items: MedicineOnList[] }) {
  const { t } = useTranslation('records');
  if (!items.length) {
    return <EmptyNote title={t('noMedicines')} body={t('noMedicinesBody')} />;
  }
  return (
    <View style={{ gap: 12 }}>
      {items.map((m) => (
        <View key={m.id} style={[{ backgroundColor: '#FFFFFF', borderRadius: 26, padding: 14, flexDirection: 'row', gap: 14, alignItems: 'center' }, shadows.soft]}>
          <MedicineArt form={m.form} colour={m.colour} imageUrl={absoluteUrl(m.image_url)} size={68} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text variant="subheading" numberOfLines={2}>
              {m.name}
            </Text>
            <Text variant="label" color={colors['ink-soft']}>
              {dosingLine(m) || t('noDose')}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 }}>
              {m.source === 'prescribed' ? (
                <Chip label={m.prescribed_by ? t('fromDoctor', { name: m.prescribed_by }) : t('prescribed')} tone="week" />
              ) : (
                <Chip label={t('addedByYou')} tone="neutral" />
              )}
              {m.ends_label ? <Chip label={m.ends_label} tone="today" /> : null}
            </View>
          </View>
        </View>
      ))}
    </View>
  );
}

function Results() {
  const { t } = useTranslation('records');
  const labs = useMyLabs();
  const all = labs.data ?? [];
  const waiting = all.filter((o) => !o.result);
  const done = all.filter((o) => o.result);
  if (!all.length) {
    return <EmptyNote title={t('noTests')} body={t('noTestsBody')} />;
  }
  return (
    <View style={{ gap: 14 }}>
      {waiting.length ? (
        <View style={[{ backgroundColor: '#FFFFFF', borderRadius: 26, padding: 16, gap: 14 }, shadows.soft]}>
          <Text variant="subheading">{t('waitingForResults')}</Text>
          {waiting.map((o) => (
            <LabRow key={o.id} order={o} action={<Chip label={o.priority === 'urgent' ? t('urgent') : t('toDo')} tone={o.priority === 'urgent' ? 'urgent' : 'neutral'} />} />
          ))}
        </View>
      ) : null}
      {done.map((o) => (
        <View key={o.id} style={[{ backgroundColor: '#FFFFFF', borderRadius: 26, padding: 16, gap: 8 }, shadows.soft]}>
          <LabRow order={o} />
          <Text variant="caption" color={colors.subtle}>
            {t('orderedBy', { name: o.doctor_name })}
          </Text>
        </View>
      ))}
    </View>
  );
}

function Reports() {
  const { t } = useTranslation('records');
  const reports = useMyReports();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const upload = async () => {
    setError(null);
    setBusy(true);
    try {
      const doc = await pickAndUpload('report');
      if (doc) await queryClient.invalidateQueries({ queryKey: recordKeys.reports });
    } catch (e) {
      setError(e instanceof Error ? e.message : t('uploadFailed'));
    } finally {
      setBusy(false);
    }
  };

  const open = async (id: string) => {
    try {
      await Linking.openURL(await documentUrl(id));
    } catch (e) {
      setError(e instanceof Error ? e.message : t('openFailed'));
    }
  };

  return (
    <View style={{ gap: 12 }}>
      <PressableScale
        onPress={upload}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={t('uploadReport')}
        accessibilityHint={t('uploadHint')}
        style={{
          borderRadius: 26,
          borderWidth: 1.5,
          borderStyle: 'dashed',
          borderColor: '#B9C6DA',
          backgroundColor: 'rgba(255,255,255,0.6)',
          padding: 18,
          flexDirection: 'row',
          alignItems: 'center',
          gap: 14,
        }}
      >
        <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' }}>
          {busy ? <ActivityIndicator color="#FFFFFF" /> : <Icon name="upload" size={22} color="#FFFFFF" />}
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="subheading">{busy ? t('uploading') : t('uploadReport')}</Text>
          <Text variant="caption">{t('uploadNote')}</Text>
        </View>
      </PressableScale>
      <ErrorNote message={error} />
      {(reports.data ?? []).map((d) => (
        <PressableScale
          key={d.id}
          onPress={() => open(d.id)}
          accessibilityRole="link"
          accessibilityLabel={t('openReport', { name: d.filename, date: d.date_label })}
          style={[{ backgroundColor: '#FFFFFF', borderRadius: 22, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12 }, shadows.soft]}
        >
          <View style={{ width: 44, height: 44, borderRadius: 15, backgroundColor: colors['blue-soft'], alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={d.content_type.startsWith('image/') ? 'image' : 'document'} size={20} color={colors['blue-deep']} />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="bodyMedium" numberOfLines={1}>
              {d.filename}
            </Text>
            <Text variant="caption">
              {t('addedOn', { date: d.date_label, size: fileSize(d.size_bytes) })}
            </Text>
          </View>
          <Icon name="arrowUpRight" size={16} color={colors.subtle} />
        </PressableScale>
      ))}
      {reports.data && !reports.data.length ? (
        <Text variant="caption" align="center" color={colors.subtle}>
          {t('nothingUploaded')}
        </Text>
      ) : null}
    </View>
  );
}
