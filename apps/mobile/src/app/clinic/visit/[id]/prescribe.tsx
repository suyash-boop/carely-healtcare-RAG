import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, ScrollView, View } from 'react-native';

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
  type Medicine,
  type PatientBrief,
  type PrescriptionItemIn,
} from '@/features/clinical/api';
import { ClinicScreen, MedicineLine, PatientStrip } from '@/features/clinical/components';
import { allergyMatch, doseOptions, DURATIONS, durationLabel, FREQUENCIES, INSTRUCTIONS } from '@/features/clinical/format';
import {
  CopilotRequestError,
  isUnavailable,
  useCheckPrescription,
  useCopilotInbox,
  useSignChecked,
  type RxCheck,
} from '@/features/copilot/api';
import { CopilotMark, CopilotUnavailableNote, WarningCard } from '@/features/copilot/components';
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
  const sign = useSignChecked(id);
  const check = useCheckPrescription(id);
  const inbox = useCopilotInbox();
  /** The check's findings, shown before signing when there are any. */
  const [review, setReview] = useState<RxCheck | null>(null);
  /** Why the copilot check was skipped (it couldn't run); signing carries on without it. */
  const [skipped, setSkipped] = useState<string | null>(null);
  const [checkFailed, setCheckFailed] = useState<string | null>(null);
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

  const payload = (): PrescriptionItemIn[] =>
    items.map((d) => ({
      medicine_id: d.medicine?.id ?? null,
      name: d.medicine ? null : d.name,
      dose: d.dose,
      frequency: d.frequency,
      duration_days: d.duration_days,
      instructions: d.instructions,
    }));

  // Known before the doctor taps sign: no key or today's limit. Consent is found out by the check.
  const copilotOff = inbox.data && !inbox.data.status.available ? inbox.data.status.reason : null;
  const offNote = skipped ?? copilotOff;

  const signWith = (checkId: string | null, acknowledged: boolean) =>
    sign.mutate(
      { items: payload(), check_id: checkId, acknowledged },
      {
        onSuccess: () => {
          setReview(null);
          router.back();
        },
        onError: (e) => {
          // The prescription changed after the check: check it again.
          if (e instanceof CopilotRequestError && e.code === 'check_outdated') runCheck();
        },
      },
    );

  const runCheck = () => {
    setCheckFailed(null);
    if (copilotOff) {
      signWith(null, false);
      return;
    }
    check.mutate(payload(), {
      onSuccess: (r) => (r.warnings.length ? setReview(r) : signWith(r.id, false)),
      onError: (e) => {
        if (isUnavailable(e)) {
          setSkipped(e.message);
          signWith(null, false);
        } else {
          setCheckFailed(e.message);
        }
      },
    });
  };

  const signError = sign.error && !(sign.error instanceof CopilotRequestError && sign.error.code === 'check_outdated') ? sign.error.message : null;
  const busy = check.isPending || sign.isPending;

  // Offer a free-text medicine only when the pharmacy has nothing by that name.
  const typedName = debounced && search.data && search.data.length === 0 ? query.trim() : null;

  return (
    <ClinicScreen
      pinned={<PatientStrip patient={patient} />}
      footer={
        <>
          {offNote ? (
            <CopilotUnavailableNote reason={`${offNote} The prescription is signed without the copilot check.`} />
          ) : items.length ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <CopilotMark size={22} />
              <Text variant="caption" color={colors['violet-deep']} style={{ flex: 1 }}>
                {check.isPending
                  ? 'Checking interactions, allergies and doses against the records…'
                  : 'The copilot checks interactions, allergies and doses before you sign.'}
              </Text>
            </View>
          ) : null}
          {review ? null : <ErrorNote message={signError} />}
          {checkFailed ? (
            <>
              <ErrorNote message={`The copilot check didn’t finish: ${checkFailed}`} />
              <Button title="Sign without the check" variant="ghost" size="md" loading={sign.isPending} onPress={() => signWith(null, false)} />
            </>
          ) : null}
          <Button
            title={
              !items.length
                ? 'Add a medicine to sign'
                : check.isPending
                  ? 'Checking…'
                  : offNote
                    ? `Sign and send (${items.length})`
                    : `Check and sign (${items.length})`
            }
            icon={<Icon name="rx" size={18} color="#FFFFFF" strokeWidth={2} />}
            disabled={!items.length}
            loading={busy}
            onPress={runCheck}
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

      <ReviewSheet
        review={review}
        patientName={patient.full_name}
        signing={sign.isPending}
        error={review ? signError : null}
        onEdit={() => setReview(null)}
        onSign={() => review && signWith(review.id, review.serious)}
      />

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

/** What the copilot's check found: serious first, each with its sources. */
function ReviewSheet({
  review,
  patientName,
  signing,
  error,
  onEdit,
  onSign,
}: {
  review: RxCheck | null;
  patientName: string;
  signing: boolean;
  error: string | null;
  onEdit: () => void;
  onSign: () => void;
}) {
  const serious = review?.warnings.filter((w) => w.severity === 'serious').length ?? 0;
  const caution = (review?.warnings.length ?? 0) - serious;
  return (
    <Sheet
      visible={review != null}
      onClose={onEdit}
      title={review?.serious ? 'Check these before signing' : 'Worth a look before signing'}
    >
      {review ? (
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <CopilotMark size={30} />
            <Text variant="caption" style={{ flex: 1 }}>
              The copilot checked this prescription against {patientName}’s records and the drug references.
            </Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {serious ? <Chip label={`${serious} serious`} tone="urgent" dot /> : null}
            {caution ? <Chip label={`${caution} to be careful with`} tone="today" dot /> : null}
          </View>
          <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: 400, flexShrink: 1 }} contentContainerStyle={{ gap: 10 }}>
            {review.warnings.map((w, i) => (
              <WarningCard key={i} warning={w} sources={review.sources} />
            ))}
          </ScrollView>
          <ErrorNote message={error} />
          {review.serious ? (
            <Text variant="caption" color={colors.muted}>
              Signing anyway records that you saw these warnings.
            </Text>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button title="Edit prescription" variant="secondary" size="md" style={{ flex: 1 }} onPress={onEdit} />
            <Button
              title={review.serious ? 'Sign anyway' : 'Sign'}
              size="md"
              style={{ flex: 1 }}
              loading={signing}
              icon={<Icon name="rx" size={16} color="#FFFFFF" strokeWidth={2} />}
              onPress={onSign}
            />
          </View>
        </View>
      ) : null}
    </Sheet>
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
