import { useTranslation } from 'react-i18next';
import { ActivityIndicator, View } from 'react-native';

import { Icon } from '@/components/icons/icon';
import { Card } from '@/components/ui/card';
import { Text } from '@/components/ui/text';
import { useVisitSummary } from '@/features/clinical/api';
import { LabRow, PrescriptionCard, VitalsGrid } from '@/features/clinical/components';
import { whenLabel12h } from '@/features/visits/components';
import { colors } from '@/theme/tokens';

/** What the doctor shared after a finished visit: diagnosis, advice, vitals, medicines, tests. */
export function VisitSummaryCard({ appointmentId, doctorName }: { appointmentId: string; doctorName: string }) {
  const { t } = useTranslation('records');
  const summary = useVisitSummary(appointmentId, true);
  if (summary.isPending) return <ActivityIndicator color={colors.violet} />;
  if (summary.isError || !summary.data.finished) {
    return (
      <Card radius={26} padding={16}>
        <Text variant="body" color={colors.muted}>
          {summary.isError ? summary.error.message : t('summary.notShared', { name: doctorName })}
        </Text>
      </Card>
    );
  }
  const s = summary.data;
  return (
    <View style={{ gap: 14 }}>
      <Card radius={26} padding={18} style={{ gap: 14 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors['mint-soft'], alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="stethoscope" size={18} color={colors['mint-deep']} />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="subheading">{t('summary.from', { name: doctorName })}</Text>
            {s.finished_label ? <Text variant="caption">{whenLabel12h(s.finished_label)}</Text> : null}
          </View>
        </View>
        {s.diagnosis ? (
          <View style={{ gap: 2 }}>
            <Text variant="caption">{t('summary.diagnosis')}</Text>
            <Text variant="bodyMedium">{s.diagnosis}</Text>
          </View>
        ) : null}
        {s.advice ? (
          <View style={{ borderLeftWidth: 3, borderLeftColor: colors.mint, paddingLeft: 12, gap: 2 }}>
            <Text variant="caption">{t('summary.advice')}</Text>
            <Text variant="body">{s.advice}</Text>
          </View>
        ) : null}
        {!s.diagnosis && !s.advice ? (
          <Text variant="body" color={colors.muted}>
            {t('summary.noAdvice')}
          </Text>
        ) : null}
        {s.vitals ? (
          <View style={{ gap: 8 }}>
            <Text variant="caption">{t('summary.measured')}</Text>
            <VitalsGrid vitals={s.vitals} />
          </View>
        ) : null}
      </Card>
      {s.prescriptions.map((rx) => (
        <PrescriptionCard key={rx.id} rx={rx} />
      ))}
      {s.lab_orders.length ? (
        <Card radius={26} padding={16} style={{ gap: 14 }}>
          <Text variant="subheading">{t('summary.testsToDo')}</Text>
          {s.lab_orders.map((o) => (
            <LabRow key={o.id} order={o} />
          ))}
        </Card>
      ) : null}
    </View>
  );
}
