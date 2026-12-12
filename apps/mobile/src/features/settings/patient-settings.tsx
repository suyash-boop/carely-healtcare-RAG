import { useQueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Keyboard, Linking, Platform, View } from 'react-native';

import { Icon } from '@/components/icons/icon';
import { GlassCard } from '@/components/ui/card';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { chatKeys, useAssistantStatus } from '@/features/assistant/api';
import { useAuth } from '@/features/auth/use-auth';
import { savedInEnglish } from '@/features/onboarding/list-parts';
import {
  PATIENT_ONBOARDING_KEY,
  PATIENT_STEPS,
  usePatientOnboarding,
  type PatientOnboarding,
} from '@/features/onboarding/patient-steps';
import { api, errorMessage } from '@/lib/api/client';
import { APP_LANGUAGES, i18n, type AppLanguage } from '@/lib/i18n';
import { useLanguage } from '@/lib/i18n/language';
import enOnboarding from '@/lib/i18n/locales/en/onboarding';
import { useDevicePreference, useDevicePreferences } from '@/lib/preferences';
import { colors, fonts, gradients, shadows } from '@/theme/tokens';

import { closeMyAccount, exportMyData, useEmailPreferences, useSaveEmailPreference } from './api';
import {
  BlockRow,
  DangerButton,
  ExplainSheet,
  GroupCard,
  IconTile,
  Note,
  ProfileCard,
  ProfileFact,
  RowStatus,
  SaveStatus,
  SectionHeader,
  SettingsFrame,
  SettingsRow,
  SwitchRow,
} from './components';
import { ageFrom } from './format';

type StepRoute = (typeof PATIENT_STEPS)[number]['route'];

/** Opens an onboarding step to change one answer; it comes back here after saving. */
function editStep(route: StepRoute) {
  router.push({ pathname: route, params: { edit: '1' } });
}

/** Everything a patient can look at or change about their account, health profile and privacy. */
export function PatientSettings() {
  const { t } = useTranslation(['settings', 'common']);
  const { signOut, signOutEverywhere } = useAuth();
  const qc = useQueryClient();
  const onboarding = usePatientOnboarding();
  const prefs = useEmailPreferences();
  const status = useAssistantStatus();
  const [explainOpen, setExplainOpen] = useState(false);
  const refreshing = onboarding.isRefetching || prefs.isRefetching || status.isRefetching;

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: PATIENT_ONBOARDING_KEY });
    void prefs.refetch();
    void status.refetch();
  };

  return (
    <SettingsFrame title={t('title')} subtitle={t('subtitle')} refreshing={refreshing} onRefresh={refresh}>
      {onboarding.data ? (
        <PatientProfile data={onboarding.data} />
      ) : (
        <GlassCard radius={28}>
          <RowStatus
            loading={onboarding.isPending}
            error={onboarding.isError ? `${t('loadError')} ${onboarding.error.message}` : null}
            onRetry={() => void onboarding.refetch()}
            retryLabel={t('common:tryAgain')}
          />
        </GlassCard>
      )}

      {onboarding.data ? (
        <>
          <SectionHeader title={t('health.title')} />
          <HealthProfile data={onboarding.data} />
          <Note icon="shield">{t('health.note')}</Note>
        </>
      ) : null}

      <SectionHeader title={t('reminders.title')} />
      <Reminders prefs={prefs} />

      <SectionHeader title={t('assistant.title')} />
      <ReadAloud voice={status.data?.voice === true} checking={status.isPending} />

      <SectionHeader title={t('language.title')} />
      <LanguageCard />

      <SectionHeader title={t('privacy.title')} />
      <PrivacyAndData data={onboarding.data} loading={onboarding.isPending} />

      <SectionHeader title={t('help.title')} />
      <EmergencyNumbers />
      <GroupCard>
        <SettingsRow
          icon="shield"
          tone="violet"
          title={t('help.howChecks')}
          subtitle={t('help.howChecksBody')}
          onPress={() => setExplainOpen(true)}
        />
      </GroupCard>

      <SectionHeader title={t('about.title')} />
      <GroupCard>
        <SettingsRow icon="info" tone="slate" title={t('about.version')} value={Constants.expoConfig?.version ?? '–'} />
        <SettingsRow icon="logout" tone="slate" title={t('about.signOut')} onPress={() => void signOut()} testID="settings-sign-out" />
        <SettingsRow
          icon="shield"
          tone="slate"
          title={t('about.signOutEverywhere')}
          subtitle={t('about.signOutEverywhereHint')}
          onPress={() => void signOutEverywhere()}
          testID="settings-sign-out-everywhere"
        />
      </GroupCard>

      <ExplainSheet
        visible={explainOpen}
        onClose={() => setExplainOpen(false)}
        title={t('help.sheet.title')}
        intro={t('help.sheet.intro')}
        points={[
          { icon: 'library', tone: 'blue', title: t('help.sheet.libraryTitle'), body: t('help.sheet.libraryBody') },
          { icon: 'check', tone: 'mint', title: t('help.sheet.checkedTitle'), body: t('help.sheet.checkedBody') },
          { icon: 'alert', tone: 'red', title: t('help.sheet.emergencyTitle'), body: t('help.sheet.emergencyBody') },
          { icon: 'lock', tone: 'amber', title: t('help.sheet.neverTitle'), body: t('help.sheet.neverBody') },
        ]}
      />
    </SettingsFrame>
  );
}

/* --- Profile header --------------------------------------------------------------------- */

function PatientProfile({ data }: { data: PatientOnboarding }) {
  const { t } = useTranslation('settings');
  const { t: to } = useTranslation('onboarding');
  const { user } = useAuth();
  const name = [data.first_name, data.last_name].filter(Boolean).join(' ') || t('profile.fallbackName');
  const age = ageFrom(data.date_of_birth);
  const sex = data.sex && data.sex !== 'undisclosed' && data.sex in enOnboarding.sex ? to(`sex.${data.sex as keyof typeof enOnboarding.sex}`) : null;

  return (
    <ProfileCard
      name={name}
      headline={t('patientAccount')}
      email={user?.email}
      facts={
        age != null || sex || data.blood_group ? (
          <>
            {age != null ? <ProfileFact icon="calendar" label={t('profile.age', { count: age })} tint={colors['blue-deep']} /> : null}
            {sex ? <ProfileFact icon="user" label={sex} tint={colors['mint-deep']} /> : null}
            {data.blood_group ? <ProfileFact icon="drop" label={t('profile.blood', { group: data.blood_group })} tint="#A3255A" /> : null}
          </>
        ) : undefined
      }
      action={{ label: t('profile.editProfile'), hint: t('profile.editHint'), onPress: () => editStep('/onboarding/patient/about') }}
    />
  );
}

/* --- Health profile --------------------------------------------------------------------- */

function HealthProfile({ data }: { data: PatientOnboarding }) {
  const { t } = useTranslation('settings');
  const { t: to } = useTranslation('onboarding');
  const allergen = savedInEnglish(enOnboarding.allergens, (k) => to(`allergens.${k}`));
  const condition = savedInEnglish(enOnboarding.conditions, (k) => to(`conditions.${k}`));
  const relationship = savedInEnglish(enOnboarding.relationships, (k) => to(`relationships.${k}`));

  /** The first two, then "+3 more". */
  const some = (items: string[]) =>
    items.length <= 2 ? items.join(', ') : `${items.slice(0, 2).join(', ')} ${t('health.more', { count: items.length - 2 })}`;

  const allergies = data.no_known_allergies
    ? t('health.noAllergies')
    : data.allergies.length
      ? some(data.allergies.map((a) => `${allergen.labelOf(a.substance)} (${to(`severity.${a.severity}`).toLowerCase()})`))
      : t('health.notAdded');

  const medicines = data.no_current_medicines
    ? t('health.noMedicines')
    : data.medicines.length
      ? some(data.medicines.map((m) => [m.name, m.dose].filter(Boolean).join(' ')))
      : t('health.notAdded');

  const ownConditions = data.conditions.filter((c) => c.kind !== 'family');
  const conditions = ownConditions.length
    ? some(ownConditions.map((c) => condition.labelOf(c.name)))
    : data.completed_steps.includes('history')
      ? t('health.noConditions')
      : t('health.notAdded');

  const bodyParts = [
    data.height_cm ? `${data.height_cm} ${to('body.cm')}` : null,
    data.weight_kg ? `${data.weight_kg} ${to('body.kg')}` : null,
    data.blood_group,
  ].filter(Boolean);
  const body = bodyParts.length ? bodyParts.join(' · ') : t('health.notAdded');

  const lifestyleParts = [
    data.smoking && data.smoking in enLifestyle.smoking ? t(`health.smoking.${data.smoking as keyof typeof enLifestyle.smoking}`) : null,
    data.alcohol && data.alcohol in enLifestyle.alcohol ? t(`health.alcohol.${data.alcohol as keyof typeof enLifestyle.alcohol}`) : null,
    data.activity && data.activity in enLifestyle.activity ? t(`health.activity.${data.activity as keyof typeof enLifestyle.activity}`) : null,
  ].filter(Boolean);
  const lifestyle = lifestyleParts.length ? lifestyleParts.join(' · ') : t('health.notAdded');

  const contact = data.emergency_contact
    ? `${data.emergency_contact.name} · ${relationship.labelOf(data.emergency_contact.relationship)}`
    : t('health.notAdded');

  const hint = t('health.editHint');
  return (
    <GroupCard>
      <SettingsRow icon="alert" tone="peach" title={t('health.allergies')} subtitle={allergies} accessibilityHint={hint} onPress={() => editStep('/onboarding/patient/allergies')} />
      <SettingsRow icon="pill" tone="blue" title={t('health.medicines')} subtitle={medicines} accessibilityHint={hint} onPress={() => editStep('/onboarding/patient/medicines')} />
      <SettingsRow icon="records" tone="rose" title={t('health.conditions')} subtitle={conditions} accessibilityHint={hint} onPress={() => editStep('/onboarding/patient/history')} />
      <SettingsRow icon="pulse" tone="mint" title={t('health.body')} subtitle={body} accessibilityHint={hint} onPress={() => editStep('/onboarding/patient/body')} />
      <SettingsRow icon="heart" tone="amber" title={t('health.lifestyle')} subtitle={lifestyle} accessibilityHint={hint} onPress={() => editStep('/onboarding/patient/lifestyle')} />
      <SettingsRow icon="phone" tone="sky" title={t('health.emergencyContact')} subtitle={contact} accessibilityHint={hint} onPress={() => editStep('/onboarding/patient/emergency-contact')} />
    </GroupCard>
  );
}

/** The lifestyle answers the API stores, so unknown values are skipped rather than shown raw. */
const enLifestyle = {
  smoking: { never: 1, former: 1, current: 1 },
  alcohol: { none: 1, occasional: 1, regular: 1 },
  activity: { low: 1, moderate: 1, high: 1 },
} as const;

/* --- Reminders -------------------------------------------------------------------------- */

function Reminders({ prefs }: { prefs: ReturnType<typeof useEmailPreferences> }) {
  const { t } = useTranslation(['settings', 'common']);
  const { user } = useAuth();
  const save = useSaveEmailPreference();

  return (
    <>
      <GroupCard>
        {prefs.data ? (
          <>
            <SwitchRow
              icon="calendar"
              tone="blue"
              title={t('reminders.visits')}
              subtitle={t('reminders.visitsBody')}
              value={prefs.data.email_reminders}
              onChange={(value) => save.mutate({ key: 'email_reminders', value })}
            />
            <SwitchRow
              icon="chat"
              tone="teal"
              title={t('reminders.messages')}
              subtitle={t('reminders.messagesBody')}
              value={prefs.data.email_messages}
              onChange={(value) => save.mutate({ key: 'email_messages', value })}
            />
          </>
        ) : (
          <RowStatus
            loading={prefs.isPending}
            error={prefs.isError ? `${t('loadError')} ${prefs.error.message}` : null}
            onRetry={() => void prefs.refetch()}
            retryLabel={t('common:tryAgain')}
          />
        )}
      </GroupCard>
      {save.isError || save.isSuccess ? (
        <SaveStatus saved={save.isSuccess} error={save.isError ? save.error.message : null} savedLabel={t('saved')} />
      ) : user?.email ? (
        <Note icon="mail">{t('reminders.note', { email: user.email })}</Note>
      ) : null}
    </>
  );
}

/* --- Care assistant --------------------------------------------------------------------- */

function ReadAloud({ voice, checking }: { voice: boolean; checking: boolean }) {
  const { t } = useTranslation('settings');
  const on = useDevicePreference('readAloud');
  const set = useDevicePreferences((s) => s.set);
  const unavailable = !checking && !voice;
  return (
    <GroupCard>
      <SwitchRow
        icon="speaker"
        tone="violet"
        accent="violet"
        title={t('assistant.readAloud')}
        subtitle={unavailable ? t('assistant.readAloudUnavailable') : t('assistant.readAloudBody')}
        value={on}
        disabled={!voice}
        onChange={(v) => set('readAloud', v)}
      />
    </GroupCard>
  );
}

/* --- Language --------------------------------------------------------------------------- */

function LanguageCard() {
  const { t } = useTranslation('settings');
  const choose = useLanguage((s) => s.choose);
  return (
    <GroupCard>
      <BlockRow icon="globe" tone="teal" title={t('language.title')} subtitle={t('language.hint')}>
        <ChoiceChips<AppLanguage>
          accessibilityLabel={t('language.title')}
          choices={APP_LANGUAGES.map((l) => ({ value: l.code, label: l.label }))}
          value={i18n.language as AppLanguage}
          onChange={choose}
        />
      </BlockRow>
    </GroupCard>
  );
}

/* --- Privacy and data ------------------------------------------------------------------- */

function PrivacyAndData({ data, loading }: { data: PatientOnboarding | undefined; loading: boolean }) {
  const { t } = useTranslation('settings');
  const qc = useQueryClient();
  // Shown straight away when switched; put back if saving fails.
  const [pending, setPending] = useState<boolean | null>(null);
  const [consentError, setConsentError] = useState<string | null>(null);
  const [consentSaved, setConsentSaved] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState<'downloaded' | 'shared' | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [closeOpen, setCloseOpen] = useState(false);
  const personalised = pending ?? data?.consent?.ai_records ?? false;

  const changeConsent = async (next: boolean) => {
    setPending(next);
    setConsentError(null);
    setConsentSaved(false);
    const { data: saved, error } = await api.PUT('/patient/onboarding/consent', {
      body: { ai_records: next, privacy: true, terms: true },
    });
    if (saved) {
      qc.setQueryData(PATIENT_ONBOARDING_KEY, saved);
      void qc.invalidateQueries({ queryKey: chatKeys.status });
      setConsentSaved(true);
    } else {
      setConsentError(errorMessage(error));
    }
    setPending(null);
  };

  const download = async () => {
    setExporting(true);
    setExported(null);
    setExportError(null);
    try {
      setExported(await exportMyData(t('privacy.shareTitle')));
    } catch (e) {
      setExportError(e instanceof Error ? e.message : errorMessage(e));
    } finally {
      setExporting(false);
    }
  };

  return (
    <>
      <GroupCard>
        {loading ? (
          <RowStatus loading />
        ) : (
          <SwitchRow
            icon="sparkle"
            tone="violet"
            accent="violet"
            title={t('privacy.personalisedTitle')}
            subtitle={t('privacy.personalisedBody')}
            subtitleLines={6}
            value={personalised}
            disabled={!data}
            onChange={(v) => {
              if (pending == null) void changeConsent(v);
            }}
          />
        )}
        <SettingsRow
          icon="download"
          tone="mint"
          title={t('privacy.download')}
          subtitle={t('privacy.downloadBody')}
          loading={exporting}
          onPress={() => void download()}
        />
        <SettingsRow
          icon="close"
          tone="red"
          destructive
          title={t('privacy.close')}
          subtitle={t('privacy.closeBody')}
          onPress={() => setCloseOpen(true)}
        />
      </GroupCard>
      <SaveStatus saved={consentSaved} error={consentError} savedLabel={t('saved')} />
      <SaveStatus
        saved={exported != null}
        error={exportError}
        savedLabel={exported === 'shared' ? t('privacy.shared') : t('privacy.downloaded')}
      />
      <CloseAccountSheet visible={closeOpen} onClose={() => setCloseOpen(false)} />
    </>
  );
}

/** How far the keyboard covers the screen, so a bottom sheet can lift its input above it (iOS). */
function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    const show = Keyboard.addListener('keyboardWillShow', (e) => setInset(e.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardWillHide', () => setInset(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return inset;
}

function CloseAccountSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t } = useTranslation('settings');
  const { user, signOut } = useAuth();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const keyboard = useKeyboardInset();
  const ready = typed.trim().toUpperCase() === 'CLOSE';

  const dismiss = () => {
    if (busy) return;
    setTyped('');
    setError(null);
    onClose();
  };

  const close = async () => {
    setBusy(true);
    setError(null);
    try {
      await closeMyAccount();
      await signOut();
    } catch (e) {
      setError(e instanceof Error ? e.message : errorMessage(e));
      setBusy(false);
    }
  };

  return (
    <Sheet visible={visible} onClose={dismiss} title={t('closeSheet.title')}>
      <View style={{ gap: 14, paddingBottom: keyboard ? Math.max(0, keyboard - 20) : 0 }}>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <IconTile icon="lock" tone="red" size={36} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="subheading">{t('closeSheet.noSignIn')}</Text>
            <Text variant="body" color={colors.muted}>
              {t('closeSheet.noSignInBody')}
            </Text>
            {user?.email ? (
              <Text variant="caption" color={colors.subtle}>
                {user.email}
              </Text>
            ) : null}
          </View>
        </View>
        <View style={{ flexDirection: 'row', gap: 12 }}>
          <IconTile icon="records" tone="blue" size={36} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="subheading">{t('closeSheet.records')}</Text>
            <Text variant="body" color={colors.muted}>
              {t('closeSheet.recordsBody')}
            </Text>
          </View>
        </View>
        <TextField
          label={t('closeSheet.typeLabel')}
          placeholder="CLOSE"
          value={typed}
          onChangeText={setTyped}
          autoCapitalize="characters"
          autoCorrect={false}
          autoComplete="off"
          editable={!busy}
          returnKeyType="done"
        />
        {error ? (
          <Text variant="label" color={colors.urgent} accessibilityLiveRegion="polite">
            {error}
          </Text>
        ) : null}
        <DangerButton title={t('closeSheet.button')} onPress={() => void close()} disabled={!ready} loading={busy} />
        <PressableScale
          onPress={dismiss}
          accessibilityRole="button"
          style={{ minHeight: 44, alignItems: 'center', justifyContent: 'center' }}
        >
          <Text variant="bodyMedium" color={colors.muted}>
            {t('closeSheet.keep')}
          </Text>
        </PressableScale>
      </View>
    </Sheet>
  );
}

/* --- Help and safety -------------------------------------------------------------------- */

const NUMBERS = [
  { key: 'ambulance', number: '108', strong: true },
  { key: 'emergency', number: '112', strong: true },
  { key: 'manas', number: '14416', strong: false },
] as const;

function EmergencyNumbers() {
  const { t } = useTranslation('settings');
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {NUMBERS.map((n) => {
          const name = t(`help.${n.key}`);
          return (
            <PressableScale
              key={n.key}
              onPress={() => void Linking.openURL(`tel:${n.number}`).catch(() => undefined)}
              accessibilityRole="button"
              accessibilityLabel={t('help.call', { name, number: n.number })}
              style={[{ flex: 1, minHeight: 112, borderRadius: 22 }, n.strong ? shadows.raised : shadows.soft]}
            >
              <View style={{ flex: 1, borderRadius: 22, overflow: 'hidden', padding: 12, gap: 6, justifyContent: 'space-between' }}>
                {n.strong ? (
                  <LinearGradient colors={gradients.emergency} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }} />
                ) : (
                  <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors['urgent-soft'], borderWidth: 1, borderColor: '#FBD0D7', borderRadius: 22 }} />
                )}
                <View
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 17,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: n.strong ? 'rgba(255,255,255,0.22)' : '#FFFFFF',
                  }}
                >
                  <Icon name="phone" size={17} color={n.strong ? '#FFFFFF' : colors.urgent} strokeWidth={2.1} />
                </View>
                <View>
                  <Text variant="number" color={n.strong ? '#FFFFFF' : colors.urgent} style={{ fontSize: 22 }}>
                    {n.number}
                  </Text>
                  <Text
                    variant="caption"
                    color={n.strong ? 'rgba(255,255,255,0.9)' : colors.urgent}
                    style={{ fontFamily: fonts.semibold }}
                    numberOfLines={2}
                  >
                    {name}
                  </Text>
                  {n.key === 'manas' ? (
                    <Text variant="caption" color={colors.urgent} numberOfLines={1} style={{ fontSize: 11 }}>
                      {t('help.manasBody')}
                    </Text>
                  ) : null}
                </View>
              </View>
            </PressableScale>
          );
        })}
      </View>
    </View>
  );
}

