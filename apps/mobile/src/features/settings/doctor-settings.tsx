import { useQueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { Icon } from '@/components/icons/icon';
import { Button } from '@/components/ui/button';
import { GlassCard } from '@/components/ui/card';
import { Chip } from '@/components/ui/chip';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { IconButton } from '@/components/ui/icon-button';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { useAuth } from '@/features/auth/use-auth';
import {
  DOCTOR_ONBOARDING_KEY,
  useDoctorOnboarding,
  useSpecialties,
  type DoctorOnboarding,
} from '@/features/onboarding/doctor-steps';
import { to12h } from '@/features/visits/format';
import { api, errorMessage } from '@/lib/api/client';
import { useDevicePreference, useDevicePreferences } from '@/lib/preferences';
import { colors, fonts, gradients } from '@/theme/tokens';

import { useCopilotUsage, useEmailPreferences, useSaveEmailPreference } from './api';
import {
  BlockRow,
  ExplainSheet,
  GroupCard,
  Note,
  ProfileCard,
  ProfileFact,
  RowStatus,
  SaveStatus,
  SectionHeader,
  SettingsFrame,
  SettingsRow,
  SwitchRow,
  Toggle,
} from './components';
import { fromMinutes, hoursSummary, toMinutes, usd, WEEKDAYS } from './format';

/** The doctor's profile, hours, notifications and copilot choices. English only. */
export function DoctorSettings() {
  const { signOut, signOutEverywhere } = useAuth();
  const qc = useQueryClient();
  const profile = useDoctorOnboarding();
  const prefs = useEmailPreferences();
  const usage = useCopilotUsage();
  const [explainOpen, setExplainOpen] = useState(false);
  const refreshing = profile.isRefetching || prefs.isRefetching || usage.isRefetching;

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: DOCTOR_ONBOARDING_KEY });
    void prefs.refetch();
    void usage.refetch();
  };

  return (
    <SettingsFrame title="Settings" subtitle="Your profile, hours and notifications" variant="clinic" refreshing={refreshing} onRefresh={refresh}>
      {profile.data ? (
        <>
          <DoctorProfile data={profile.data} />
          <SectionHeader title="Availability" />
          <Availability data={profile.data} />
        </>
      ) : (
        <GlassCard radius={28}>
          <RowStatus
            loading={profile.isPending}
            error={profile.isError ? `Couldn’t load your profile. ${profile.error.message}` : null}
            onRetry={() => void profile.refetch()}
            retryLabel="Try again"
          />
        </GlassCard>
      )}

      <SectionHeader title="Notifications" />
      <Notifications prefs={prefs} />

      <SectionHeader title="Copilot" />
      <Copilot usage={usage} />

      <SectionHeader title="Help" />
      <GroupCard>
        <SettingsRow
          icon="shield"
          tone="violet"
          title="How the copilot works"
          subtitle="Sources, checks, and what it never does on its own"
          onPress={() => setExplainOpen(true)}
        />
      </GroupCard>

      <SectionHeader title="About" />
      <GroupCard>
        <SettingsRow icon="info" tone="slate" title="App version" value={Constants.expoConfig?.version ?? '–'} />
        <SettingsRow
          icon="user"
          tone="slate"
          title="Closing your account"
          subtitle="To close your account, contact the hospital’s administrator."
        />
        <SettingsRow icon="logout" tone="slate" title="Sign out" onPress={() => void signOut()} testID="settings-sign-out" />
        <SettingsRow
          icon="shield"
          tone="slate"
          title={"Sign out of all devices"}
          subtitle={"Ends every session, on phones and computers"}
          onPress={() => void signOutEverywhere()}
          testID="settings-sign-out-everywhere"
        />
      </GroupCard>

      <ExplainSheet
        visible={explainOpen}
        onClose={() => setExplainOpen(false)}
        title="How the copilot works"
        intro="The copilot helps with paperwork and checks. You stay in charge of every decision."
        points={[
          {
            icon: 'document',
            tone: 'blue',
            title: 'Summaries cite the record',
            body: 'Every point in a patient summary links to the note, result or report it came from, and is checked against it. Anything it can’t back up is removed.',
          },
          {
            icon: 'rx',
            tone: 'peach',
            title: 'Prescriptions are checked before you sign',
            body: 'Allergies, interactions and doses are checked against the patient’s record, and warnings show before you sign.',
          },
          {
            icon: 'send',
            tone: 'amber',
            title: 'Drafts are never sent without you',
            body: 'Visit notes and replies to patients stay drafts until you review and send them yourself.',
          },
          {
            icon: 'lock',
            tone: 'mint',
            title: 'Only with the patient’s permission',
            body: 'It only works for patients who allowed AI use of their records. For everyone else it stays off.',
          },
        ]}
      />
    </SettingsFrame>
  );
}

/* --- Profile header --------------------------------------------------------------------- */

const STATUS_CHIP: Record<DoctorOnboarding['verification_status'], { label: string; tone: 'verified' | 'today' | 'urgent' | 'neutral' }> = {
  approved: { label: 'Verified', tone: 'verified' },
  pending: { label: 'Verification pending', tone: 'today' },
  rejected: { label: 'Not approved', tone: 'urgent' },
  draft: { label: 'Profile not finished', tone: 'neutral' },
};

function DoctorProfile({ data }: { data: DoctorOnboarding }) {
  const { user } = useAuth();
  const specialties = useSpecialties();
  const specialty = data.specialty ? (specialties.data?.find((s) => s.id === data.specialty)?.name ?? data.specialty) : null;
  const headline = [specialty, data.sub_specialty].filter(Boolean).join(' · ');
  const name = data.full_name || user?.email || 'Your profile';
  const status = STATUS_CHIP[data.verification_status];
  const where = [data.department, data.hospital].filter(Boolean).join(', ');

  return (
    <ProfileCard
      variant="clinic"
      name={name}
      headline={headline || null}
      email={user?.email}
      facts={
        <>
          {data.verification_status === 'approved' ? <VerifiedBadge /> : <Chip label={status.label} tone={status.tone} dot size="md" />}
          {data.qualifications ? <ProfileFact icon="library" label={data.qualifications} tint={colors['blue-deep']} /> : null}
          {data.years_experience != null ? (
            <ProfileFact
              icon="clock"
              label={`${data.years_experience} ${data.years_experience === 1 ? 'year' : 'years'} experience`}
              tint={colors.today}
            />
          ) : null}
          {where ? <ProfileFact icon="location" label={where} tint={colors['mint-deep']} /> : null}
        </>
      }
    >
      {data.registration_number ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            padding: 12,
            borderRadius: 16,
            backgroundColor: 'rgba(255,255,255,0.6)',
            borderWidth: 1,
            borderColor: 'rgba(255,255,255,0.9)',
          }}
          accessible
          accessibilityLabel={`Registration ${data.registration_number}${data.registration_council ? `, ${data.registration_council}` : ''}`}
        >
          <Icon name="shield" size={18} color={colors['mint-deep']} strokeWidth={2} />
          <View style={{ flex: 1 }}>
            <Text variant="caption" color={colors.subtle}>
              Registration
            </Text>
            <Text variant="label" color={colors.ink} style={{ fontFamily: fonts.semibold }}>
              {data.registration_number}
              {data.registration_council ? <Text variant="label" color={colors.muted}>{` · ${data.registration_council}`}</Text> : null}
            </Text>
          </View>
        </View>
      ) : null}
    </ProfileCard>
  );
}

function VerifiedBadge() {
  return (
    <View style={{ height: 30, borderRadius: 15, overflow: 'hidden' }}>
      <LinearGradient
        colors={['#3CCB93', colors.mint]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ height: 30, paddingHorizontal: 12, flexDirection: 'row', alignItems: 'center', gap: 5 }}
      >
        <Icon name="check" size={13} color="#FFFFFF" strokeWidth={3} />
        <Text variant="label" color="#FFFFFF" style={{ fontFamily: fonts.semibold, fontSize: 12.5 }}>
          Verified
        </Text>
      </LinearGradient>
    </View>
  );
}

/* --- Availability ----------------------------------------------------------------------- */

type VisitType = 'in_person' | 'video';

function Availability({ data }: { data: DoctorOnboarding }) {
  const qc = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [pendingTypes, setPendingTypes] = useState<VisitType[] | null>(null);
  const [typesError, setTypesError] = useState<string | null>(null);
  const [typesSaved, setTypesSaved] = useState(false);
  const lines = hoursSummary(data.weekly_hours);
  const types = pendingTypes ?? (data.consultation_types.filter((c) => c === 'in_person' || c === 'video') as VisitType[]);

  const saveTypes = async (next: VisitType[]) => {
    setTypesSaved(false);
    if (next.length === 0) {
      setTypesError('Keep at least one visit type on.');
      return;
    }
    setTypesError(null);
    setPendingTypes(next);
    const { data: saved, error } = await api.PUT('/doctor/profile/visit-types', { body: { consultation_types: next } });
    if (saved) {
      qc.setQueryData(DOCTOR_ONBOARDING_KEY, saved);
      setTypesSaved(true);
    } else {
      setTypesError(errorMessage(error));
    }
    setPendingTypes(null);
  };

  return (
    <>
      <GroupCard>
        <BlockRow
          icon="clock"
          tone="blue"
          title="Weekly hours"
          subtitle={data.slot_minutes ? `${data.slot_minutes}-minute appointments` : null}
        >
          <View style={{ gap: 6, paddingLeft: 50 }}>
            {lines.length ? (
              lines.map((line) => (
                <View key={line} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.blue }} />
                  <Text variant="bodyMedium" style={{ flex: 1 }}>
                    {line}
                  </Text>
                </View>
              ))
            ) : (
              <Text variant="body" color={colors.muted}>
                No hours set. Patients can’t book you yet.
              </Text>
            )}
          </View>
        </BlockRow>
        <SettingsRow icon="calendar" tone="sky" title="Edit hours" subtitle="Days, times and appointment length" onPress={() => setEditing(true)} />
        <BlockRow icon="video" tone="teal" title="Visit types" subtitle="How patients can see you">
          <ChoiceChips<VisitType>
            multiple
            accessibilityLabel="Visit types"
            choices={[
              { value: 'in_person', label: 'In person', icon: <Icon name="location" size={15} color={colors.ink} strokeWidth={2} /> },
              { value: 'video', label: 'Video', icon: <Icon name="video" size={15} color={colors.ink} strokeWidth={2} /> },
            ]}
            value={types}
            onChange={(next) => {
              if (pendingTypes == null) void saveTypes(next);
            }}
          />
        </BlockRow>
      </GroupCard>
      {typesError || typesSaved ? (
        <SaveStatus saved={typesSaved} error={typesError} savedLabel="Visit types saved" />
      ) : (
        <Note icon="calendar">Changing your hours doesn’t move visits that are already booked.</Note>
      )}
      <HoursSheet visible={editing} data={data} onClose={() => setEditing(false)} />
    </>
  );
}

type Day = { on: boolean; start: string; end: string };
const SLOTS = [10, 15, 20, 30, 45, 60] as const;
type Slot = (typeof SLOTS)[number];
const STEP = 30;

function initialDays(data: DoctorOnboarding): Day[] {
  return WEEKDAYS.map((_, weekday) => {
    const h = data.weekly_hours.find((x) => x.weekday === weekday);
    return h ? { on: true, start: h.start, end: h.end } : { on: false, start: '09:00', end: '17:00' };
  });
}

function HoursSheet({ visible, data, onClose }: { visible: boolean; data: DoctorOnboarding; onClose: () => void }) {
  return (
    <Sheet visible={visible} onClose={onClose} title="Weekly hours">
      {/* Mounted only while open, so it starts from the saved hours each time. */}
      {visible ? <HoursEditor data={data} onDone={onClose} /> : null}
    </Sheet>
  );
}

function HoursEditor({ data, onDone }: { data: DoctorOnboarding; onDone: () => void }) {
  const qc = useQueryClient();
  const [days, setDays] = useState<Day[]>(() => initialDays(data));
  const [slot, setSlot] = useState<Slot>(() => (SLOTS as readonly number[]).includes(data.slot_minutes ?? 0) ? (data.slot_minutes as Slot) : 15);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = (i: number, patch: Partial<Day>) => {
    setError(null);
    setDays((ds) => ds.map((d, j) => (j === i ? { ...d, ...patch } : d)));
  };
  const firstOn = days.findIndex((d) => d.on);
  const copyToAll = () => {
    const src = days[firstOn];
    if (!src) return;
    setDays((ds) => ds.map((d) => (d.on ? { ...d, start: src.start, end: src.end } : d)));
  };

  const save = async () => {
    const open = days.map((d, weekday) => ({ ...d, weekday })).filter((d) => d.on);
    if (!open.length) return setError('Turn on at least one day.');
    const bad = open.find((d) => toMinutes(d.start) >= toMinutes(d.end));
    if (bad) return setError(`${WEEKDAYS[bad.weekday]}: the end time must be after the start time.`);
    setBusy(true);
    setError(null);
    const { data: saved, error: apiError } = await api.PUT('/doctor/profile/hours', {
      body: { weekly_hours: open.map(({ weekday, start, end }) => ({ weekday, start, end })), slot_minutes: slot },
    });
    setBusy(false);
    if (!saved) return setError(errorMessage(apiError));
    qc.setQueryData(DOCTOR_ONBOARDING_KEY, saved);
    void qc.invalidateQueries({ queryKey: ['doctor', 'schedule'] });
    onDone();
  };

  return (
    <View style={{ gap: 12 }}>
      <ScrollView style={{ maxHeight: 430 }} contentContainerStyle={{ gap: 8, paddingBottom: 4 }} showsVerticalScrollIndicator={false}>
        {days.map((d, i) => (
          <DayRow key={WEEKDAYS[i]} label={WEEKDAYS[i]!} day={d} onChange={(patch) => update(i, patch)} />
        ))}
        {days.filter((d) => d.on).length > 1 ? (
          <PressableScale
            onPress={copyToAll}
            accessibilityRole="button"
            accessibilityLabel={`Use ${WEEKDAYS[firstOn]}’s hours for every open day`}
            style={{ alignSelf: 'flex-start', minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 }}
          >
            <Icon name="copy" size={15} color={colors['blue-deep']} strokeWidth={2} />
            <Text variant="label" color={colors['blue-deep']} style={{ fontFamily: fonts.semibold }}>
              Use {WEEKDAYS[firstOn]}’s hours for every open day
            </Text>
          </PressableScale>
        ) : null}
        <ChoiceChips<string>
          label="Length of each appointment"
          choices={SLOTS.map((m) => ({ value: String(m), label: `${m} min` }))}
          value={String(slot)}
          onChange={(v) => setSlot(Number(v) as Slot)}
        />
        <Note icon="calendar">Visits already booked stay as they are.</Note>
      </ScrollView>
      {error ? (
        <View accessibilityLiveRegion="polite" style={{ backgroundColor: colors['urgent-soft'], borderRadius: 14, paddingVertical: 10, paddingHorizontal: 14 }}>
          <Text variant="label" color={colors.urgent}>
            {error}
          </Text>
        </View>
      ) : null}
      <Button title="Save hours" onPress={() => void save()} loading={busy} fullWidth />
    </View>
  );
}

function DayRow({ label, day, onChange }: { label: string; day: Day; onChange: (patch: Partial<Day>) => void }) {
  const start = toMinutes(day.start);
  const end = toMinutes(day.end);
  return (
    <View
      style={{
        borderRadius: 18,
        padding: 12,
        gap: 10,
        backgroundColor: day.on ? '#F3F8FF' : '#F6F7F9',
        borderWidth: 1,
        borderColor: day.on ? '#D9E7FF' : 'transparent',
      }}
    >
      <PressableScale
        onPress={() => onChange({ on: !day.on })}
        accessibilityRole="switch"
        accessibilityLabel={`${label}, open for visits`}
        accessibilityState={{ checked: day.on }}
        hitSlop={{ top: 6, bottom: 6 }}
        pressedScale={0.98}
        style={{ flexDirection: 'row', alignItems: 'center', minHeight: 32 }}
      >
        <Text variant="subheading" style={{ flex: 1 }} color={day.on ? colors.ink : colors.subtle}>
          {label}
        </Text>
        {!day.on ? (
          <Text variant="caption" color={colors.subtle} style={{ marginRight: 10 }}>
            Closed
          </Text>
        ) : null}
        <Toggle on={day.on} />
      </PressableScale>
      {day.on ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <TimeStepper
            label={`${label} start`}
            value={day.start}
            onEarlier={start - STEP >= 0 ? () => onChange({ start: fromMinutes(start - STEP) }) : undefined}
            onLater={start + STEP < end ? () => onChange({ start: fromMinutes(start + STEP) }) : undefined}
          />
          <Text variant="label" color={colors.subtle}>
            to
          </Text>
          <TimeStepper
            label={`${label} end`}
            value={day.end}
            onEarlier={end - STEP > start ? () => onChange({ end: fromMinutes(end - STEP) }) : undefined}
            onLater={end + STEP <= 23 * 60 + 30 ? () => onChange({ end: fromMinutes(end + STEP) }) : undefined}
          />
        </View>
      ) : null}
    </View>
  );
}

function TimeStepper({ label, value, onEarlier, onLater }: { label: string; value: string; onEarlier?: () => void; onLater?: () => void }) {
  return (
    <View
      style={{ flex: 1, flexDirection: 'row', alignItems: 'center', backgroundColor: '#FFFFFF', borderRadius: 22, borderWidth: 1, borderColor: colors.line, height: 44 }}
    >
      <IconButton icon="back" label={`${label} earlier`} variant="plain" size={40} iconSize={16} onPress={onEarlier} style={{ opacity: onEarlier ? 1 : 0.3 }} />
      <Text
        variant="label"
        color={colors.ink}
        style={{ flex: 1, textAlign: 'center', fontFamily: fonts.semibold }}
        accessibilityLabel={`${label} ${to12h(value)}`}
      >
        {to12h(value)}
      </Text>
      <IconButton icon="chevronRight" label={`${label} later`} variant="plain" size={40} iconSize={16} onPress={onLater} style={{ opacity: onLater ? 1 : 0.3 }} />
    </View>
  );
}

/* --- Notifications ---------------------------------------------------------------------- */

function Notifications({ prefs }: { prefs: ReturnType<typeof useEmailPreferences> }) {
  const { user } = useAuth();
  const save = useSaveEmailPreference();
  return (
    <>
      <GroupCard>
        {prefs.data ? (
          <>
            <SwitchRow
              icon="bell"
              tone="peach"
              title="Alerts from patients’ chats"
              subtitle="An email when the care assistant flags something a patient said for you to look at."
              value={prefs.data.email_alerts}
              onChange={(value) => save.mutate({ key: 'email_alerts', value })}
            />
            <SwitchRow
              icon="chat"
              tone="teal"
              title="Messages from patients"
              subtitle="An email when a patient writes to you."
              value={prefs.data.email_messages}
              onChange={(value) => save.mutate({ key: 'email_messages', value })}
            />
          </>
        ) : (
          <RowStatus
            loading={prefs.isPending}
            error={prefs.isError ? `Couldn’t load your email choices. ${prefs.error.message}` : null}
            onRetry={() => void prefs.refetch()}
            retryLabel="Try again"
          />
        )}
      </GroupCard>
      {save.isError || save.isSuccess ? (
        <SaveStatus saved={save.isSuccess} error={save.isError ? save.error.message : null} savedLabel="Saved" />
      ) : user?.email ? (
        <Note icon="mail">Emails go to {user.email}.</Note>
      ) : null}
    </>
  );
}

/* --- Copilot ---------------------------------------------------------------------------- */

function Copilot({ usage }: { usage: ReturnType<typeof useCopilotUsage> }) {
  const auto = useDevicePreference('autoSummary');
  const set = useDevicePreferences((s) => s.set);
  const u = usage.data;
  const share = u && u.daily_budget_usd > 0 ? Math.min(1, u.today_usd / u.daily_budget_usd) : 0;
  const full = share >= 1;

  return (
    <GroupCard>
      {u ? (
        <BlockRow
          icon="chart"
          tone="violet"
          title="Today’s copilot use"
          subtitle="Shared by all doctors at the hospital"
          right={
            <Text variant="label" color={colors['violet-deep']} style={{ fontFamily: fonts.semibold }}>
              {usd(u.today_usd)}
              <Text variant="label" color={colors.subtle}>{` / ${usd(u.daily_budget_usd)}`}</Text>
            </Text>
          }
        >
          <View
            accessibilityRole="progressbar"
            accessibilityLabel="Copilot spending today"
            accessibilityValue={{ min: 0, max: 100, now: Math.round(share * 100) }}
            style={{ height: 10, borderRadius: 5, backgroundColor: colors['violet-soft'], overflow: 'hidden' }}
          >
            <LinearGradient
              colors={full ? gradients.emergency : gradients.violet}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={{ width: `${Math.max(share * 100, share > 0 ? 3 : 0)}%`, height: '100%', borderRadius: 5 }}
            />
          </View>
          <Text variant="caption" color={full ? colors.urgent : colors.muted}>
            {full
              ? 'The daily cap is reached. The copilot pauses until tomorrow.'
              : `${Math.round(share * 100)}% of the daily cap used. Resets at midnight.`}
          </Text>
        </BlockRow>
      ) : (
        <RowStatus
          loading={usage.isPending}
          error={usage.isError ? `Couldn’t load copilot use. ${usage.error.message}` : null}
          onRetry={() => void usage.refetch()}
          retryLabel="Try again"
        />
      )}
      <SwitchRow
        icon="sparkle"
        tone="violet"
        accent="violet"
        title="Summarise patients when I open them"
        subtitle="The copilot writes a summary as soon as you open a patient without an up-to-date one. Saved on this device."
        value={auto}
        onChange={(v) => set('autoSummary', v)}
      />
    </GroupCard>
  );
}
