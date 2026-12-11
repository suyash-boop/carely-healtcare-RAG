import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Linking, View } from 'react-native';

import { Icon } from '@/components/icons/icon';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Text } from '@/components/ui/text';
import {
  documentUrl,
  useLabTests,
  usePatientChart,
  useStartVisit,
  type LabOrder,
  type PatientChart,
} from '@/features/clinical/api';
import {
  ClinicScreen,
  FactRow,
  LabRow,
  LinkButton,
  MedicineLine,
  medicineOnListLines,
  PatientStrip,
  Quiet,
  Section,
  Timeline,
  VitalsGrid,
  type TimelineEntry,
} from '@/features/clinical/components';
import { bpLabel, fileSize } from '@/features/clinical/format';
import { ResultSheet } from '@/features/clinical/sheets';
import { isUnavailable, useMakeSummary, usePatientSummary } from '@/features/copilot/api';
import { CopilotMark, CopilotSummaryCard, ThinkingDots } from '@/features/copilot/components';
import { EmptyNote, ErrorNote, whenLabel12h } from '@/features/visits/components';
import { to12h } from '@/features/visits/format';
import { useDevicePreference } from '@/lib/preferences';
import { colors, shadows } from '@/theme/tokens';

/**
 * The copilot summary card. With "Summarise patients when I open them" on in Settings, asks for
 * a summary straight away when there's no up-to-date one and the copilot can be used.
 */
function CopilotSummary({ patientId }: { patientId: string }) {
  const auto = useDevicePreference('autoSummary');
  const state = usePatientSummary(patientId);
  const { mutate, isPending, error } = useMakeSummary(patientId);
  const asked = useRef(false);

  useEffect(() => {
    if (!auto || asked.current || !state.data) return;
    const { status, summary } = state.data;
    if (!status.available || (summary && !summary.stale)) return;
    asked.current = true;
    mutate();
  }, [auto, state.data, mutate]);

  if (isPending) return <AutoSummaryWorking />;
  return (
    <>
      {error && !isUnavailable(error) ? <ErrorNote message={error.message} /> : null}
      <CopilotSummaryCard patientId={patientId} />
    </>
  );
}

function AutoSummaryWorking() {
  return (
    <View style={[{ backgroundColor: '#FFFFFF', borderRadius: 26 }, shadows.soft]}>
      <LinearGradient
        colors={['#EFEBFF', 'rgba(255,255,255,0)']}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 16, borderRadius: 26 }}
      >
        <CopilotMark size={34} />
        <View style={{ flex: 1, gap: 4 }} accessibilityLiveRegion="polite">
          <Text variant="subheading" color={colors['violet-deep']}>
            Summarising this patient
          </Text>
          <Text variant="caption">This takes about 15 seconds</Text>
        </View>
        <ThinkingDots />
      </LinearGradient>
    </View>
  );
}

const READING_LABEL: Record<string, (v: number, v2: number | null | undefined) => string> = {
  blood_pressure: (v, v2) => `${v}/${v2 ?? '?'} mmHg`,
  heart_rate: (v) => `${v} bpm`,
  blood_sugar: (v) => `${v} mg/dL`,
  sleep: (v) => `${Math.floor(v / 60)} h ${Math.round(v % 60)} min`,
  weight: (v) => `${v} kg`,
};
const READING_NAME: Record<string, string> = {
  blood_pressure: 'Blood pressure',
  heart_rate: 'Heart rate',
  blood_sugar: 'Blood sugar',
  sleep: 'Sleep',
  weight: 'Weight',
};

export default function PatientScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const chart = usePatientChart(id);
  const tests = useLabTests();
  const start = useStartVisit();
  const [resultFor, setResultFor] = useState<LabOrder | null>(null);

  if (chart.isPending) {
    return (
      <ClinicScreen>
        <ActivityIndicator color={colors.blue} style={{ marginTop: 40 }} />
      </ClinicScreen>
    );
  }
  if (chart.isError) {
    return (
      <ClinicScreen>
        <EmptyNote title="Couldn't open this patient" body={chart.error.message} />
      </ClinicScreen>
    );
  }

  const c = chart.data;
  const visit = c.today_visit;
  const startOrOpen = () => {
    if (!visit) return;
    if (visit.encounter_id) {
      router.push({ pathname: '/clinic/visit/[id]', params: { id: visit.encounter_id } });
      return;
    }
    start.mutate(visit.appointment_id, {
      onSuccess: (enc) => router.push({ pathname: '/clinic/visit/[id]', params: { id: enc.id } }),
    });
  };

  return (
    <ClinicScreen
      pinned={<PatientStrip patient={c.patient} />}
      footer={
        visit ? (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Icon name="clock" size={16} color={colors.muted} />
              <Text variant="label" style={{ flex: 1 }} numberOfLines={1}>
                Today at {to12h(visit.time_label)}
                {visit.reason ? `: ${visit.reason}` : ''}
              </Text>
            </View>
            <ErrorNote message={start.error?.message} />
            <Button
              title={visit.encounter_id ? 'Continue visit' : 'Start visit'}
              icon={<Icon name="stethoscope" size={18} color="#FFFFFF" />}
              loading={start.isPending}
              onPress={startOrOpen}
            />
          </>
        ) : undefined
      }
    >
      {!visit && c.next_visit_label ? (
        <Chip label={`Next visit ${whenLabel12h(c.next_visit_label)}`} tone="week" dot size="md" />
      ) : null}

      <CopilotSummary patientId={c.patient.id} />

      <Section title="Vitals" icon="pulse">
        {c.vitals[0] ? (
          <>
            <VitalsGrid vitals={c.vitals[0]} />
            <Quiet>{`Taken in clinic ${whenLabel12h(c.vitals[0].when_label)}`}</Quiet>
            {c.vitals.length > 1 ? <VitalsTrend chart={c} /> : null}
          </>
        ) : (
          <Quiet>No vitals taken in clinic yet.</Quiet>
        )}
        {c.home_readings.length ? (
          <View style={{ gap: 8, paddingTop: 4 }}>
            <Text variant="label" color={colors.subtle}>
              Logged at home
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {c.home_readings.map((r) => (
                <View key={r.kind} style={{ backgroundColor: '#F3F6FB', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 }}>
                  <Text variant="caption">{READING_NAME[r.kind] ?? r.kind}</Text>
                  <Text variant="label" color={colors.ink}>
                    {(READING_LABEL[r.kind] ?? ((v: number) => String(v)))(r.value, r.value2)}
                  </Text>
                </View>
              ))}
            </View>
          </View>
        ) : null}
      </Section>

      <Section title="Conditions" icon="heart">
        {c.conditions.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {c.conditions.map((x) => (
              <Chip
                key={`${x.kind}-${x.name}`}
                label={x.kind === 'surgery' ? `${x.name} (surgery)` : x.status === 'past' ? `${x.name} (past)` : x.name}
                tone={x.status === 'current' && x.kind === 'condition' ? 'week' : 'neutral'}
                size="md"
              />
            ))}
          </View>
        ) : (
          <Quiet>None recorded.</Quiet>
        )}
      </Section>

      <Section title="Medicines" icon="pill">
        {c.medicines.length ? (
          c.medicines.map((m) => (
            <MedicineLine key={m.id} name={m.name} form={m.form} colour={m.colour} imageUrl={m.image_url} lines={medicineOnListLines(m)} />
          ))
        ) : (
          <Quiet>No current medicines.</Quiet>
        )}
      </Section>

      <Section title="Lab tests" icon="flask">
        {c.labs.length ? (
          c.labs.map((o) => (
            <LabRow
              key={o.id}
              order={o}
              action={o.status === 'ordered' ? <LinkButton title="Result" onPress={() => setResultFor(o)} /> : undefined}
            />
          ))
        ) : (
          <Quiet>No tests ordered yet.</Quiet>
        )}
      </Section>

      {c.reports.length ? (
        <Section title="Reports the patient uploaded" icon="document">
          {c.reports.map((d) => (
            <PressableScale
              key={d.id}
              onPress={async () => Linking.openURL(await documentUrl(d.id))}
              accessibilityRole="link"
              accessibilityLabel={`Open ${d.filename}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
            >
              <View style={{ width: 38, height: 38, borderRadius: 13, backgroundColor: '#F3F6FB', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={d.content_type.startsWith('image/') ? 'image' : 'document'} size={18} color={colors['ink-soft']} />
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="bodyMedium" numberOfLines={1}>
                  {d.filename}
                </Text>
                <Text variant="caption">
                  {d.date_label}, {fileSize(d.size_bytes)}
                </Text>
              </View>
              <Icon name="arrowUpRight" size={16} color={colors.subtle} />
            </PressableScale>
          ))}
        </Section>
      ) : null}

      <Section title="Timeline" icon="clock">
        {timeline(c).length ? <Timeline entries={timeline(c)} /> : <Quiet>Nothing yet. Visits, prescriptions and tests appear here.</Quiet>}
      </Section>

      <Section title="Profile" icon="user">
        <FactRow label="Date of birth" value={c.date_of_birth ? new Date(c.date_of_birth).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : null} />
        <FactRow label="Height" value={c.height_cm ? `${c.height_cm} cm` : null} />
        <FactRow label="Weight" value={c.weight_kg ? `${c.weight_kg} kg` : null} />
        <FactRow label="Smoking" value={c.smoking} />
        <FactRow label="Alcohol" value={c.alcohol} />
        <FactRow label="Activity" value={c.activity} />
        {c.emergency_contact ? (
          <PressableScale
            onPress={() => Linking.openURL(`tel:${c.emergency_contact!.phone}`)}
            accessibilityRole="button"
            accessibilityLabel={`Call ${c.emergency_contact.name}, ${c.emergency_contact.relationship}`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#F3F6FB', borderRadius: 16, padding: 12, marginTop: 4 }}
          >
            <Icon name="phone" size={18} color={colors['blue-deep']} />
            <View style={{ flex: 1 }}>
              <Text variant="label" color={colors.ink}>
                {c.emergency_contact.name}, {c.emergency_contact.relationship}
              </Text>
              <Text variant="caption">{c.emergency_contact.phone}</Text>
            </View>
          </PressableScale>
        ) : null}
      </Section>

      <ResultSheet order={resultFor} tests={tests.data ?? []} onClose={() => setResultFor(null)} />
    </ClinicScreen>
  );
}

/** Blood pressure and heart rate over the last few clinic visits, oldest to newest. */
function VitalsTrend({ chart }: { chart: PatientChart }) {
  const rows = [...chart.vitals].reverse().filter((v) => bpLabel(v) || v.heart_rate != null);
  if (rows.length < 2) return null;
  return (
    <View style={{ gap: 6 }}>
      <Text variant="label" color={colors.subtle}>
        Earlier visits
      </Text>
      {rows.slice(-4).map((v) => (
        <View key={v.id} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Text variant="caption">{v.when_label.split(',')[0]}</Text>
          <Text variant="caption" color={colors.ink}>
            {[bpLabel(v) ? `${bpLabel(v)} mmHg` : null, v.heart_rate != null ? `${v.heart_rate} bpm` : null].filter(Boolean).join(', ')}
          </Text>
        </View>
      ))}
    </View>
  );
}

function timeline(c: PatientChart): TimelineEntry[] {
  const entries: (TimelineEntry & { at: string })[] = [];
  for (const e of c.encounters) {
    entries.push({
      key: `e-${e.id}`,
      at: e.started_at,
      when: e.date_label,
      title: `Visit with ${e.doctor_name}`,
      detail: e.diagnosis ?? e.complaint,
      icon: 'stethoscope',
      tint: colors['blue-soft'],
      ink: colors['blue-deep'],
    });
  }
  for (const rx of c.prescriptions) {
    entries.push({
      key: `rx-${rx.id}`,
      at: rx.signed_at,
      when: rx.date_label,
      title: `Prescription, ${rx.items.length} ${rx.items.length === 1 ? 'medicine' : 'medicines'}`,
      detail: rx.items.map((i) => i.name).join(', '),
      icon: 'rx',
      tint: '#FFF0E6',
      ink: '#A6461A',
    });
  }
  for (const o of c.labs) {
    if (!o.result) continue;
    entries.push({
      key: `lab-${o.id}`,
      at: o.result.resulted_at,
      when: o.result.resulted_label,
      title: `${o.test_name}: ${o.result.value} ${o.result.unit}`,
      detail: o.result.flag === 'normal' ? 'In the typical range' : o.result.flag === 'high' ? 'Above the typical range' : 'Below the typical range',
      icon: 'flask',
      tint: o.result.flag === 'normal' ? colors['mint-soft'] : colors['urgent-soft'],
      ink: o.result.flag === 'normal' ? colors['mint-deep'] : colors.urgent,
    });
  }
  return entries.sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 20);
}
