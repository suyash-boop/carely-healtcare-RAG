import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { Icon } from '@/components/icons/icon';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { useCancelLab, useEncounter, useFinishVisit, useSaveNotes, type Encounter } from '@/features/clinical/api';
import {
  ClinicScreen,
  LabRow,
  LinkButton,
  MedicineLine,
  medicineOnListLines,
  PatientStrip,
  PrescriptionCard,
  Quiet,
  Section,
  VitalsGrid,
} from '@/features/clinical/components';
import { FinishSheet, LabOrderSheet, VitalsSheet } from '@/features/clinical/sheets';
import { EmptyNote, ErrorNote } from '@/features/visits/components';
import { to12h } from '@/features/visits/format';
import { colors } from '@/theme/tokens';

type NoteField = 'complaint' | 'notes' | 'diagnosis' | 'advice';

export default function VisitWorkspace() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const enc = useEncounter(id);

  if (enc.isPending) {
    return (
      <ClinicScreen>
        <ActivityIndicator color={colors.blue} style={{ marginTop: 40 }} />
      </ClinicScreen>
    );
  }
  if (enc.isError) {
    return (
      <ClinicScreen>
        <EmptyNote title="Couldn't open this visit" body={enc.error.message} />
      </ClinicScreen>
    );
  }
  return <Workspace encounter={enc.data} />;
}

function Workspace({ encounter: e }: { encounter: Encounter }) {
  const [vitalsOpen, setVitalsOpen] = useState(false);
  const [labsOpen, setLabsOpen] = useState(false);
  const [finishOpen, setFinishOpen] = useState(false);
  const finish = useFinishVisit(e.id);
  const cancelLab = useCancelLab(e.id);
  const open = e.status === 'in_progress';
  const medicinesPrescribed = e.prescriptions.reduce((n, rx) => n + rx.items.length, 0);
  const activeOrders = e.lab_orders.filter((o) => o.status !== 'cancelled');
  const detail = e.time_label ? `${e.consultation_type === 'video' ? 'Video visit' : 'Visit'} at ${to12h(e.time_label)}` : undefined;

  return (
    <ClinicScreen
      pinned={<PatientStrip patient={e.patient} detail={detail} />}
      right={open ? <Chip label="In visit" tone="week" dot size="md" /> : <Chip label="Finished" tone="verified" check size="md" />}
      footer={
        open ? (
          <Button
            title="Finish visit"
            icon={<Icon name="check" size={18} color="#FFFFFF" strokeWidth={2.4} />}
            onPress={() => setFinishOpen(true)}
          />
        ) : (
          <Button title="Back to queue" variant="secondary" onPress={() => router.replace('/doctor/queue')} />
        )
      }
    >
      <Notes encounter={e} editable={open} />

      <Section title="Vitals" icon="pulse" right={open ? <LinkButton title={e.vitals.length ? 'Again' : 'Record'} onPress={() => setVitalsOpen(true)} /> : undefined}>
        {e.vitals[0] ? <VitalsGrid vitals={e.vitals[0]} /> : <Quiet>Not taken in this visit.</Quiet>}
      </Section>

      <Section
        title="Prescription"
        icon="rx"
        right={
          open ? (
            <LinkButton
              title={e.prescriptions.length ? 'Add more' : 'Write'}
              onPress={() => router.push({ pathname: '/clinic/visit/[id]/prescribe', params: { id: e.id } })}
            />
          ) : undefined
        }
      >
        {e.prescriptions.length ? (
          e.prescriptions.map((rx) => <PrescriptionCard key={rx.id} rx={rx} />)
        ) : (
          <Quiet>{open ? 'Nothing prescribed yet.' : 'Nothing was prescribed.'}</Quiet>
        )}
        {e.medicines.length ? (
          <View style={{ gap: 10, paddingTop: 4 }}>
            <Text variant="label" color={colors.subtle}>
              Already taking
            </Text>
            {e.medicines
              .filter((m) => !e.prescriptions.some((rx) => rx.items.some((it) => it.name === m.name)))
              .map((m) => (
                <MedicineLine key={m.id} name={m.name} form={m.form} colour={m.colour} imageUrl={m.image_url} lines={medicineOnListLines(m)} />
              ))}
          </View>
        ) : null}
      </Section>

      <Section title="Lab tests" icon="flask" right={open ? <LinkButton title="Order" onPress={() => setLabsOpen(true)} /> : undefined}>
        {activeOrders.length ? (
          activeOrders.map((o) => (
            <LabRow
              key={o.id}
              order={o}
              action={
                open && o.status === 'ordered' ? (
                  <LinkButton title="Remove" icon="close" onPress={() => cancelLab.mutate(o.id)} />
                ) : undefined
              }
            />
          ))
        ) : (
          <Quiet>{open ? 'No tests ordered.' : 'No tests were ordered.'}</Quiet>
        )}
        <ErrorNote message={cancelLab.error?.message} />
      </Section>

      <VitalsSheet encounterId={e.id} visible={vitalsOpen} onClose={() => setVitalsOpen(false)} />
      <LabOrderSheet
        encounterId={e.id}
        visible={labsOpen}
        onClose={() => setLabsOpen(false)}
        alreadyOrdered={activeOrders.filter((o) => o.status === 'ordered').map((o) => o.test_code)}
      />
      <FinishSheet
        visible={finishOpen}
        onClose={() => setFinishOpen(false)}
        loading={finish.isPending}
        error={finish.error?.message}
        summary={{ advice: Boolean(e.diagnosis || e.advice), medicines: medicinesPrescribed, tests: activeOrders.length }}
        onConfirm={() => finish.mutate(undefined, { onSuccess: () => setFinishOpen(false) })}
      />
    </ClinicScreen>
  );
}

const FIELDS: { key: NoteField; label: string; placeholder: string; helper?: string; multiline?: boolean }[] = [
  { key: 'complaint', label: 'Reason for visit', placeholder: 'What brought them in' },
  { key: 'notes', label: 'Notes', placeholder: 'History, examination, thinking', helper: 'Only the care team sees these.', multiline: true },
  { key: 'diagnosis', label: 'Diagnosis', placeholder: 'e.g. Type 2 diabetes', helper: 'The patient sees this.' },
  { key: 'advice', label: 'Advice for the patient', placeholder: 'What to do at home, when to come back', helper: 'The patient sees this.', multiline: true },
];

/** Notes save when you leave a field, so nothing is lost if the doctor is called away. */
function Notes({ encounter: e, editable }: { encounter: Encounter; editable: boolean }) {
  const save = useSaveNotes(e.id);
  const [draft, setDraft] = useState<Record<NoteField, string>>({
    complaint: e.complaint ?? '',
    notes: e.notes ?? '',
    diagnosis: e.diagnosis ?? '',
    advice: e.advice ?? '',
  });
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const commit = (key: NoteField) => {
    const value = draft[key].trim();
    if (value === (e[key] ?? '')) return;
    save.mutate({ [key]: value || null }, { onSuccess: () => setSavedAt(Date.now()) });
  };

  // Hide "Saved" after a moment.
  useEffect(() => {
    if (!savedAt) return;
    const t = setTimeout(() => setSavedAt(null), 2500);
    return () => clearTimeout(t);
  }, [savedAt]);

  if (!editable) {
    const filled = FIELDS.filter((f) => (e[f.key] ?? '').trim());
    return (
      <Section title="Notes" icon="note">
        {filled.length ? (
          filled.map((f) => (
            <View key={f.key} style={{ gap: 2 }}>
              <Text variant="label" color={colors.subtle}>
                {f.label}
              </Text>
              <Text variant="body">{e[f.key]}</Text>
            </View>
          ))
        ) : (
          <Quiet>No notes were written.</Quiet>
        )}
      </Section>
    );
  }

  return (
    <Section
      title="Notes"
      icon="note"
      right={
        save.isPending ? (
          <Text variant="caption">Saving…</Text>
        ) : savedAt ? (
          <Chip label="Saved" tone="verified" check />
        ) : undefined
      }
    >
      {FIELDS.map((f) => (
        <TextField
          key={f.key}
          label={f.label}
          placeholder={f.placeholder}
          helper={f.helper}
          value={draft[f.key]}
          onChangeText={(v) => setDraft((d) => ({ ...d, [f.key]: v }))}
          onBlur={() => commit(f.key)}
          multiline={f.multiline}
        />
      ))}
      <ErrorNote message={save.error?.message} />
    </Section>
  );
}
