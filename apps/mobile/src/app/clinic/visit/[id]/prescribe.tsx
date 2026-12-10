import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { MedicineArt } from '@/components/health/medicine-art';
import { Icon } from '@/components/icons/icon';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { IconButton } from '@/components/ui/icon-button';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import {
  absoluteUrl,
  useEncounter,
  useMedicineSearch,
  useSignPrescription,
  type Medicine,
  type PatientBrief,
} from '@/features/clinical/api';
import { ClinicScreen, MedicineLine, PatientStrip } from '@/features/clinical/components';
import { allergyMatch, doseOptions, DURATIONS, durationLabel, FREQUENCIES, INSTRUCTIONS } from '@/features/clinical/format';
import { EmptyNote, ErrorNote, SectionTitle } from '@/features/visits/components';
import { colors, shadows } from '@/theme/tokens';

/** A line on the prescription before it's signed. */
type Draft = {
  key: string;
  medicine: Pick<Medicine, 'id' | 'name' | 'generic_name' | 'drug_class' | 'form' | 'colour' | 'image_url' | 'prescription_only'> | null;
  name: string;
  dose: string;
  frequency: string;
  duration_days: number | null;
  instructions: string | null;
  /** Already on the pad (editing it) rather than being added. */
  added?: boolean;
};

export default function PrescriptionWriter() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const enc = useEncounter(id);
  const sign = useSignPrescription(id);
  const [items, setItems] = useState<Draft[]>([]);
  const [editing, setEditing] = useState<Draft | null>(null);
  const nextKey = useRef(0);
  const [query, setQuery] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 200);
    return () => clearTimeout(t);
  }, [query]);
  const search = useMedicineSearch(debounced);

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
  const patient = enc.data.patient;

  const startFrom = (m: Medicine | null, typed?: string) =>
    setEditing({
      key: `${m?.id ?? typed}-${(nextKey.current += 1)}`,
      medicine: m,
      name: m?.name ?? typed ?? '',
      dose: doseOptions(m?.form)[0]!,
      frequency: 'Once a day',
      duration_days: 5,
      instructions: null,
    });

  const signNow = () =>
    sign.mutate(
      {
        items: items.map((d) => ({
          medicine_id: d.medicine?.id ?? null,
          name: d.medicine ? null : d.name,
          dose: d.dose,
          frequency: d.frequency,
          duration_days: d.duration_days,
          instructions: d.instructions,
        })),
      },
      { onSuccess: () => router.back() },
    );

  // Offer a free-text medicine only when the pharmacy has nothing by that name.
  const typedName = debounced && search.data && search.data.length === 0 ? query.trim() : null;

  return (
    <ClinicScreen
      pinned={<PatientStrip patient={patient} />}
      footer={
        <>
          <ErrorNote message={sign.error?.message} />
          <Button
            title={items.length ? `Sign and send (${items.length})` : 'Add a medicine to sign'}
            icon={<Icon name="rx" size={18} color="#FFFFFF" strokeWidth={2} />}
            disabled={!items.length}
            loading={sign.isPending}
            onPress={signNow}
          />
        </>
      }
    >
      <Text variant="title" accessibilityRole="header">
        Write prescription
      </Text>

      {/* The pad: what will be signed. */}
      <View
        style={[
          { backgroundColor: '#FFFFFF', borderRadius: 26, padding: 16, gap: 14, borderWidth: 1, borderColor: '#E6ECF5' },
          shadows.soft,
        ]}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Text style={{ fontSize: 34, lineHeight: 36, color: colors['blue-deep'], fontStyle: 'italic' }} accessibilityElementsHidden>
            ℞
          </Text>
          <View style={{ flex: 1 }}>
            <Text variant="subheading">For {patient.full_name}</Text>
            <Text variant="caption">Signed in your name when you send it</Text>
          </View>
        </View>
        <View style={{ height: 1, backgroundColor: '#E6ECF5' }} />
        {items.length === 0 ? (
          <Text variant="label" color={colors.subtle}>
            Search the pharmacy below and tap a medicine to add it.
          </Text>
        ) : (
          items.map((d) => {
            const clash = d.medicine ? allergyMatch(d.medicine, patient.allergies) : allergyMatch({ name: d.name }, patient.allergies);
            return (
              <View key={d.key} style={{ gap: 8 }}>
                <MedicineLine
                  name={d.name}
                  form={d.medicine?.form}
                  colour={d.medicine?.colour}
                  imageUrl={d.medicine?.image_url}
                  lines={[[d.dose, d.frequency.toLowerCase(), d.instructions?.toLowerCase()].filter(Boolean).join(', '), durationLabel(d.duration_days)]}
                  right={
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      <IconButton icon="note" label={`Change ${d.name}`} variant="soft" size={36} iconSize={16} onPress={() => setEditing(d)} />
                      <IconButton
                        icon="close"
                        label={`Remove ${d.name}`}
                        variant="soft"
                        size={36}
                        iconSize={16}
                        onPress={() => setItems((xs) => xs.filter((x) => x.key !== d.key))}
                      />
                    </View>
                  }
                />
                {clash ? <AllergyWarning substance={clash.substance} /> : null}
              </View>
            );
          })
        )}
      </View>

      <View style={{ gap: 10 }}>
        <SectionTitle>Pharmacy</SectionTitle>
        <TextField
          label="Search medicines"
          placeholder="Name, generic name or use"
          value={query}
          onChangeText={setQuery}
          autoCorrect={false}
          leading={<Icon name="search" size={18} color={colors.subtle} />}
        />
        {search.isPending ? <ActivityIndicator color={colors.blue} /> : null}
        {search.isError ? <ErrorNote message={search.error.message} /> : null}
        {(search.data ?? []).map((m) => (
          <ResultRow key={m.id} medicine={m} patient={patient} added={items.some((d) => d.medicine?.id === m.id)} onPress={() => startFrom(m)} />
        ))}
        {typedName ? (
          <PressableScale
            onPress={() => startFrom(null, typedName)}
            accessibilityRole="button"
            accessibilityLabel={`Add ${typedName} as typed`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 20, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.line }}
          >
            <Icon name="plus" size={18} color={colors['blue-deep']} />
            <Text variant="label" color={colors['blue-deep']} style={{ flex: 1 }}>
              Add “{typedName}” (not in the pharmacy)
            </Text>
          </PressableScale>
        ) : null}
      </View>

      <ItemSheet
        draft={editing}
        patient={patient}
        onClose={() => setEditing(null)}
        onSave={(d) => {
          setItems((xs) => (xs.some((x) => x.key === d.key) ? xs.map((x) => (x.key === d.key ? d : x)) : [...xs, d]));
          setEditing(null);
        }}
      />
    </ClinicScreen>
  );
}

function AllergyWarning({ substance }: { substance: string }) {
  return (
    <View
      accessibilityRole="alert"
      style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors['urgent-soft'], borderRadius: 14, padding: 10 }}
    >
      <Icon name="alert" size={16} color={colors.urgent} strokeWidth={2.2} />
      <Text variant="label" color={colors.urgent} style={{ flex: 1 }}>
        Patient is allergic to {substance}. Check before signing.
      </Text>
    </View>
  );
}

function ResultRow({ medicine: m, patient, added, onPress }: { medicine: Medicine; patient: PatientBrief; added: boolean; onPress: () => void }) {
  const clash = allergyMatch(m, patient.allergies);
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${m.name}, ${m.drug_class ?? ''}${clash ? `, warning: allergic to ${clash.substance}` : ''}`}
      style={[{ backgroundColor: '#FFFFFF', borderRadius: 22, padding: 12, gap: 8 }, shadows.soft]}
    >
      <MedicineLine
        name={m.name}
        form={m.form}
        colour={m.colour}
        imageUrl={m.image_url}
        lines={[m.drug_class, m.pack]}
        right={
          <View style={{ alignItems: 'flex-end', gap: 6 }}>
            <Chip label={m.prescription_only ? 'Rx' : 'OTC'} tone={m.prescription_only ? 'prescription' : 'otc'} />
            {added ? <Icon name="check" size={16} color={colors['mint-deep']} strokeWidth={2.4} /> : null}
          </View>
        }
      />
      {clash ? <AllergyWarning substance={clash.substance} /> : null}
    </PressableScale>
  );
}

function ItemSheet({
  draft,
  patient,
  onClose,
  onSave,
}: {
  draft: Draft | null;
  patient: PatientBrief;
  onClose: () => void;
  onSave: (d: Draft) => void;
}) {
  return (
    <Sheet visible={draft != null} onClose={onClose} title={draft ? draft.name : undefined}>
      {draft ? <ItemForm key={draft.key} draft={draft} patient={patient} onSave={onSave} /> : null}
    </Sheet>
  );
}

function ItemForm({ draft, patient, onSave }: { draft: Draft; patient: PatientBrief; onSave: (d: Draft) => void }) {
  const [d, setD] = useState(draft);
  const doses = Array.from(new Set([...doseOptions(d.medicine?.form), d.dose]));
  const clash = allergyMatch(d.medicine ?? { name: d.name }, patient.allergies);
  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <MedicineArt form={d.medicine?.form} colour={d.medicine?.colour} imageUrl={absoluteUrl(d.medicine?.image_url)} size={56} />
        <Text variant="caption" style={{ flex: 1 }}>
          {d.medicine ? [d.medicine.generic_name, d.medicine.drug_class].filter(Boolean).join(', ') : 'Not in the pharmacy catalogue'}
        </Text>
      </View>
      {clash ? <AllergyWarning substance={clash.substance} /> : null}
      <ChoiceChips label="Dose" value={d.dose} onChange={(v) => setD({ ...d, dose: v })} choices={doses.map((x) => ({ value: x, label: x }))} />
      <ChoiceChips
        label="How often"
        value={d.frequency}
        onChange={(v) => setD({ ...d, frequency: v })}
        choices={FREQUENCIES.map((x) => ({ value: x, label: x }))}
      />
      <ChoiceChips
        label="For how long"
        value={String(d.duration_days ?? 'ongoing')}
        onChange={(v) => setD({ ...d, duration_days: v === 'ongoing' ? null : Number(v) })}
        choices={DURATIONS.map((x) => ({ value: String(x ?? 'ongoing'), label: durationLabel(x) }))}
      />
      <ChoiceChips
        label="When (optional)"
        value={d.instructions ?? ''}
        onChange={(v) => setD({ ...d, instructions: v === d.instructions ? null : v })}
        choices={INSTRUCTIONS.map((x) => ({ value: x, label: x }))}
      />
      <Button title={d.added ? 'Save changes' : 'Add to prescription'} onPress={() => onSave({ ...d, added: true })} />
    </View>
  );
}
