import { FlashList } from '@shopify/flash-list';
import { useQueryClient } from '@tanstack/react-query';
import { memo, useCallback, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Linking, ScrollView, View } from 'react-native';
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
  type DocumentBrief,
  type LabOrder,
  type MedicineOnList,
  type Prescription,
} from '@/features/clinical/api';
import { LabRow, PrescriptionCard } from '@/features/clinical/components';
import { dosingLine, fileSize } from '@/features/clinical/format';
import { pickAndUpload } from '@/features/documents/upload';
import { EmptyNote, ErrorNote } from '@/features/visits/components';
import { colors, fonts, shadows } from '@/theme/tokens';

type Tab = 'medicines' | 'prescriptions' | 'results' | 'reports';

const TABS: Tab[] = ['medicines', 'prescriptions', 'results', 'reports'];

/** One row of the list for the open tab. */
type Row =
  | { kind: 'medicine'; key: string; medicine: MedicineOnList }
  | { kind: 'prescription'; key: string; rx: Prescription }
  | { kind: 'waiting'; key: string; orders: LabOrder[] }
  | { kind: 'result'; key: string; order: LabOrder }
  | { kind: 'upload'; key: string }
  | { kind: 'report'; key: string; doc: DocumentBrief }
  | { kind: 'nothingUploaded'; key: string };

export default function PatientRecords() {
  const { t } = useTranslation(['records', 'common']);
  const insets = useSafeAreaInsets();
  const [tab, setTab] = useState<Tab>('medicines');
  const medicines = useMyMedicines();
  const prescriptions = useMyPrescriptions();
  const labs = useMyLabs();
  const reports = useMyReports();
  const active = { medicines, prescriptions, results: labs, reports }[tab];
  const upload = useReportUpload();

  const counts: Record<Tab, number | undefined> = {
    medicines: medicines.data?.length,
    prescriptions: prescriptions.data?.length,
    results: labs.data?.length,
    reports: reports.data?.length,
  };

  const rows = useMemo<Row[]>(() => {
    switch (tab) {
      case 'medicines':
        return (medicines.data ?? []).map((m) => ({ kind: 'medicine', key: m.id, medicine: m }));
      case 'prescriptions':
        return (prescriptions.data ?? []).map((rx) => ({ kind: 'prescription', key: rx.id, rx }));
      case 'results': {
        const all = labs.data ?? [];
        const waiting = all.filter((o) => !o.result);
        const done = all.filter((o) => o.result);
        return [
          ...(waiting.length ? [{ kind: 'waiting', key: 'waiting', orders: waiting } as Row] : []),
          ...done.map((o): Row => ({ kind: 'result', key: o.id, order: o })),
        ];
      }
      case 'reports': {
        // Only once loaded: until then the loading state shows instead of the upload card.
        if (!reports.data) return [];
        const docs = reports.data.map((d): Row => ({ kind: 'report', key: d.id, doc: d }));
        return [{ kind: 'upload', key: 'upload' }, ...docs, ...(docs.length ? [] : [{ kind: 'nothingUploaded', key: 'none' } as Row])];
      }
    }
  }, [tab, medicines.data, prescriptions.data, labs.data, reports.data]);

  const renderItem = ({ item }: { item: Row }) => {
    switch (item.kind) {
      case 'medicine':
        return <MedicineCard medicine={item.medicine} />;
      case 'prescription':
        return <PrescriptionCard rx={item.rx} />;
      case 'waiting':
        return (
          <View style={[{ backgroundColor: '#FFFFFF', borderRadius: 26, padding: 16, gap: 14 }, shadows.soft]}>
            <Text variant="subheading" accessibilityRole="header">
              {t('waitingForResults')}
            </Text>
            {item.orders.map((o) => (
              <LabRow
                key={o.id}
                order={o}
                action={<Chip label={o.priority === 'urgent' ? t('urgent') : t('toDo')} tone={o.priority === 'urgent' ? 'urgent' : 'neutral'} />}
              />
            ))}
          </View>
        );
      case 'result':
        return <ResultRow order={item.order} />;
      case 'upload':
        return <UploadCard busy={upload.busy} error={upload.error} onPress={upload.upload} />;
      case 'report':
        return <ReportRow doc={item.doc} onOpen={upload.open} />;
      case 'nothingUploaded':
        return (
          <Text variant="caption" align="center" color={colors.subtle}>
            {t('nothingUploaded')}
          </Text>
        );
    }
  };

  const header = (
    <View style={{ gap: 18, paddingBottom: 18 }}>
      <View style={{ gap: 4, paddingHorizontal: 18 }}>
        <Text variant="title" accessibilityRole="header">
          {t('title')}
        </Text>
        <Text variant="body" color={colors.muted}>
          {t('subtitle')}
        </Text>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityRole="tablist"
        contentContainerStyle={{ gap: 8, paddingHorizontal: 18 }}
      >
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
              hitSlop={{ top: 2, bottom: 2 }}
              testID={`records-tab-${value}`}
              style={[
                { minHeight: 40, paddingHorizontal: 15, borderRadius: 20, flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: on ? colors.ink : 'rgba(255,255,255,0.85)' },
                on ? shadows.raised : null,
              ]}
            >
              <Text variant="label" color={on ? '#FFFFFF' : colors.ink} maxFontSizeMultiplier={1.4} style={{ fontFamily: fonts.semibold }}>
                {label}
              </Text>
              {n ? (
                <Text variant="caption" color={on ? 'rgba(255,255,255,0.7)' : colors.subtle} maxFontSizeMultiplier={1.4} style={{ fontFamily: fonts.semibold }}>
                  {n}
                </Text>
              ) : null}
            </PressableScale>
          );
        })}
      </ScrollView>
    </View>
  );

  const empty = active.isPending ? (
    <ActivityIndicator color={colors.violet} style={{ marginTop: 30 }} />
  ) : active.isError ? (
    <EmptyNote
      title={t('loadFailed')}
      body={active.error.message}
      action={<Button title={t('common:tryAgain')} variant="secondary" size="md" onPress={() => active.refetch()} />}
    />
  ) : tab === 'medicines' ? (
    <EmptyNote title={t('noMedicines')} body={t('noMedicinesBody')} />
  ) : tab === 'prescriptions' ? (
    <EmptyNote title={t('noPrescriptions')} body={t('noPrescriptionsBody')} />
  ) : tab === 'results' ? (
    <EmptyNote title={t('noTests')} body={t('noTestsBody')} />
  ) : null;

  return (
    <View style={{ flex: 1 }}>
      <MeshBackground />
      <FlashList
        data={rows}
        // The open tab is part of the identity, so switching tabs never reuses another tab's layout.
        extraData={upload}
        keyExtractor={(r) => `${tab}-${r.key}`}
        getItemType={(r) => r.kind}
        renderItem={({ item }) => <View style={{ paddingHorizontal: 18, paddingBottom: 12 }}>{renderItem({ item })}</View>}
        ListHeaderComponent={header}
        ListEmptyComponent={<View style={{ paddingHorizontal: 18 }}>{empty}</View>}
        refreshing={active.isRefetching}
        onRefresh={() => void active.refetch()}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: insets.top + 14, paddingBottom: insets.bottom + PILL_TAB_BAR_SPACE }}
      />
    </View>
  );
}

const MedicineCard = memo(function MedicineCard({ medicine: m }: { medicine: MedicineOnList }) {
  const { t } = useTranslation('records');
  return (
    <View style={[{ backgroundColor: '#FFFFFF', borderRadius: 26, padding: 14, flexDirection: 'row', gap: 14, alignItems: 'center' }, shadows.soft]}>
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
  );
});

const ResultRow = memo(function ResultRow({ order: o }: { order: LabOrder }) {
  const { t } = useTranslation('records');
  return (
    <View style={[{ backgroundColor: '#FFFFFF', borderRadius: 26, padding: 16, gap: 8 }, shadows.soft]}>
      <LabRow order={o} />
      <Text variant="caption" color={colors.subtle}>
        {t('orderedBy', { name: o.doctor_name })}
      </Text>
    </View>
  );
});

/** Uploading a report and opening one: shared by the upload card and the report rows. */
function useReportUpload() {
  const { t } = useTranslation('records');
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const upload = useCallback(async () => {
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
  }, [queryClient, t]);

  const open = useCallback(
    async (id: string) => {
      try {
        await Linking.openURL(await documentUrl(id));
      } catch (e) {
        setError(e instanceof Error ? e.message : t('openFailed'));
      }
    },
    [t],
  );

  return useMemo(() => ({ busy, error, upload, open }), [busy, error, upload, open]);
}

function UploadCard({ busy, error, onPress }: { busy: boolean; error: string | null; onPress: () => void }) {
  const { t } = useTranslation('records');
  return (
    <View style={{ gap: 12 }}>
      <PressableScale
        onPress={onPress}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={t('uploadReport')}
        accessibilityHint={t('uploadHint')}
        accessibilityState={{ disabled: busy, busy }}
        testID="records-upload"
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
    </View>
  );
}

const ReportRow = memo(function ReportRow({ doc: d, onOpen }: { doc: DocumentBrief; onOpen: (id: string) => void }) {
  const { t } = useTranslation('records');
  return (
    <PressableScale
      onPress={() => onOpen(d.id)}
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
        <Text variant="caption">{t('addedOn', { date: d.date_label, size: fileSize(d.size_bytes) })}</Text>
      </View>
      <Icon name="arrowUpRight" size={16} color={colors.subtle} />
    </PressableScale>
  );
});
