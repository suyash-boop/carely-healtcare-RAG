import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, RefreshControl, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from '@/components/icons/icon';
import { PILL_TAB_BAR_SPACE } from '@/components/navigation/pill-tab-bar';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/chip';
import { MeshBackground } from '@/components/ui/mesh-background';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Sheet } from '@/components/ui/sheet';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import {
  consultationLabel,
  humanize,
  useApproveDoctor,
  useDoctorsForReview,
  useRejectDoctor,
  whenLabel,
  type DoctorReview,
  type ReviewStatus,
} from '@/features/admin/doctors-api';
import { documentUrl } from '@/features/clinical/api';
import { EmptyNote } from '@/features/visits/components';
import { colors, gradients, shadows } from '@/theme/tokens';

const TABS: { status: ReviewStatus; label: string }[] = [
  { status: 'pending', label: 'Waiting' },
  { status: 'approved', label: 'Approved' },
  { status: 'rejected', label: 'Rejected' },
];

const EMPTY: Record<ReviewStatus, { title: string; body: string }> = {
  pending: { title: 'No one is waiting', body: 'New doctor sign-ups show up here once they send their details.' },
  approved: { title: 'No approved doctors yet', body: 'Doctors you approve are listed here.' },
  rejected: { title: 'No rejected sign-ups', body: 'Sign-ups you turn down are listed here with your reason.' },
};

/** Admin: check each doctor's registration and certificate, then approve or reject them. */
export default function DoctorReviews() {
  const insets = useSafeAreaInsets();
  const [status, setStatus] = useState<ReviewStatus>('pending');
  const [open, setOpen] = useState<DoctorReview | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const pending = useDoctorsForReview('pending');
  const list = useDoctorsForReview(status);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 6000);
    return () => clearTimeout(timer);
  }, [notice]);

  const waiting = pending.data ?? [];

  return (
    <View style={{ flex: 1 }}>
      <MeshBackground variant="clinic" />
      <ScrollView
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={list.isRefetching}
            onRefresh={() => {
              void list.refetch();
              void pending.refetch();
            }}
          />
        }
        contentContainerStyle={{
          paddingTop: insets.top + 18,
          paddingBottom: insets.bottom + PILL_TAB_BAR_SPACE,
          paddingHorizontal: 18,
          gap: 16,
        }}
      >
        <View style={{ gap: 4 }}>
          <Text variant="title" accessibilityRole="header">
            Doctors
          </Text>
          <Text variant="body" color={colors.muted}>
            Check each doctor’s registration before they can see patients.
          </Text>
        </View>

        {notice ? <Notice text={notice} /> : null}

        {pending.isSuccess ? <WaitingBanner waiting={waiting} onOpen={(d) => setOpen(d)} /> : null}

        <View style={{ flexDirection: 'row', gap: 8 }} accessibilityRole="tablist">
          {TABS.map((t) => (
            <Chip
              key={t.status}
              size="md"
              label={t.status === 'pending' && waiting.length ? `${t.label} · ${waiting.length}` : t.label}
              selected={status === t.status}
              tone={status === t.status ? 'ai' : 'glass'}
              onPress={() => setStatus(t.status)}
              testID={`doctors-tab-${t.status}`}
            />
          ))}
        </View>

        {list.isPending ? (
          <ActivityIndicator color={colors.blue} style={{ marginTop: 30 }} />
        ) : list.isError ? (
          <EmptyNote title="Couldn’t load doctors" body={list.error.message} />
        ) : list.data.length === 0 ? (
          <EmptyNote title={EMPTY[status].title} body={EMPTY[status].body} />
        ) : (
          list.data.map((d) => <DoctorCard key={d.id} d={d} onPress={() => setOpen(d)} />)
        )}
      </ScrollView>

      <ReviewSheet
        doctor={open}
        onClose={() => setOpen(null)}
        onDone={(message) => {
          setOpen(null);
          setNotice(message);
        }}
      />
    </View>
  );
}

function WaitingBanner({ waiting, onOpen }: { waiting: DoctorReview[]; onOpen: (d: DoctorReview) => void }) {
  if (waiting.length === 0) {
    return (
      <View
        style={[
          { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 24, backgroundColor: 'rgba(229,246,238,0.92)' },
        ]}
      >
        <View style={{ width: 42, height: 42, borderRadius: 14, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
          <Icon name="check" size={20} color={colors['mint-deep']} strokeWidth={2.4} />
        </View>
        <View style={{ flex: 1 }}>
          <Text variant="subheading" color={colors['mint-deep']}>
            You’re all caught up
          </Text>
          <Text variant="caption" color={colors['mint-deep']}>
            No doctor is waiting for review.
          </Text>
        </View>
      </View>
    );
  }
  const first = waiting[0]!;
  const count = waiting.length;
  return (
    <PressableScale
      onPress={() => onOpen(first)}
      accessibilityRole="button"
      accessibilityLabel={`${count} ${count === 1 ? 'doctor is' : 'doctors are'} waiting. Review ${first.full_name ?? first.email}`}
      style={[{ borderRadius: 28 }, shadows.violet]}
    >
      <LinearGradient
        colors={gradients.assistantInk}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={{ borderRadius: 28, padding: 18, gap: 14, overflow: 'hidden' }}
      >
        <View
          importantForAccessibility="no"
          style={{ position: 'absolute', right: -30, top: -40, width: 150, height: 150, borderRadius: 75, backgroundColor: 'rgba(255,255,255,0.12)' }}
        />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flexDirection: 'row' }}>
            {waiting.slice(0, 3).map((d, i) => (
              <View key={d.id} style={{ marginLeft: i === 0 ? 0 : -14, borderRadius: 26, borderWidth: 2, borderColor: '#8572F2' }}>
                <Avatar name={d.full_name ?? d.email} size={44} ring={false} decorative />
              </View>
            ))}
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="heading" color="#FFFFFF">
              {count === 1 ? '1 doctor is waiting' : `${count} doctors are waiting`}
            </Text>
            <Text variant="caption" color="rgba(255,255,255,0.86)">
              {count === 1 ? `${first.full_name ?? first.email} sent their details ${whenLabel(first.submitted_at)}.` : `Oldest sent ${whenLabel(first.submitted_at)}.`}
            </Text>
          </View>
        </View>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            alignSelf: 'flex-start',
            gap: 6,
            paddingVertical: 8,
            paddingHorizontal: 14,
            borderRadius: 999,
            backgroundColor: 'rgba(255,255,255,0.2)',
            borderWidth: 1,
            borderColor: 'rgba(255,255,255,0.35)',
          }}
        >
          <Text variant="label" color="#FFFFFF">
            {count === 1 ? 'Review now' : 'Start with the oldest'}
          </Text>
          <Icon name="chevronRight" size={16} color="#FFFFFF" strokeWidth={2.2} />
        </View>
      </LinearGradient>
    </PressableScale>
  );
}

function Notice({ text }: { text: string }) {
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 20, backgroundColor: 'rgba(229,246,238,0.95)' }}
    >
      <Icon name="mail" size={18} color={colors['mint-deep']} />
      <Text variant="label" color={colors['mint-deep']} style={{ flex: 1 }}>
        {text}
      </Text>
    </View>
  );
}

function statusChip(d: DoctorReview) {
  if (d.verification_status === 'approved') return <Chip label={`Approved ${whenLabel(d.verified_at)}`} tone="verified" check />;
  if (d.verification_status === 'rejected') return <Chip label={`Rejected ${whenLabel(d.verified_at)}`} tone="urgent" />;
  return <Chip label={`Sent ${whenLabel(d.submitted_at)}`} tone="week" dot />;
}

function DoctorCard({ d, onPress }: { d: DoctorReview; onPress: () => void }) {
  const name = d.full_name ?? d.email;
  const line = [humanize(d.specialty), d.years_experience != null ? `${d.years_experience} yrs` : null].filter(Boolean).join(' · ');
  return (
    <PressableScale
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${name}${line ? `, ${line}` : ''}. Open to review.`}
      style={[{ backgroundColor: '#FFFFFF', borderRadius: 26, padding: 16, gap: 12 }, shadows.soft]}
      testID={`doctor-card-${d.id}`}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Avatar name={name} size={52} decorative />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="subheading" numberOfLines={1}>
            {name}
          </Text>
          {line ? (
            <Text variant="caption" color={colors.muted} numberOfLines={1}>
              {line}
            </Text>
          ) : null}
          <Text variant="caption" color={colors.subtle} numberOfLines={1}>
            {d.email}
          </Text>
        </View>
        <Icon name="chevronRight" size={18} color={colors.subtle} />
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {statusChip(d)}
        {d.registration_number ? <Chip label={`Reg. ${d.registration_number}`} tone="neutral" /> : null}
        {d.certificate_document_id ? <Chip label="Certificate attached" tone="ai" /> : <Chip label="No certificate" tone="today" />}
      </View>
    </PressableScale>
  );
}

function ReviewSheet({
  doctor,
  onClose,
  onDone,
}: {
  doctor: DoctorReview | null;
  onClose: () => void;
  onDone: (message: string) => void;
}) {
  return (
    <Sheet
      visible={doctor !== null}
      onClose={onClose}
      title={doctor?.verification_status === 'pending' ? 'Review doctor' : 'Doctor details'}
    >
      {/* Keyed by doctor, so the form starts fresh for each one. */}
      {doctor ? <ReviewBody key={doctor.id} doctor={doctor} onDone={onDone} /> : null}
    </Sheet>
  );
}

function ReviewBody({ doctor, onDone }: { doctor: DoctorReview; onDone: (message: string) => void }) {
  const { height } = useWindowDimensions();
  const approve = useApproveDoctor();
  const reject = useRejectDoctor();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const name = doctor.full_name ?? doctor.email;
  const isPending = doctor.verification_status === 'pending';
  const busy = approve.isPending || reject.isPending;
  const trimmed = reason.trim();

  const openCertificate = async () => {
    if (!doctor.certificate_document_id) return;
    setOpening(true);
    setError(null);
    try {
      await Linking.openURL(await documentUrl(doctor.certificate_document_id));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t open the certificate.');
    } finally {
      setOpening(false);
    }
  };

  const facts: { icon: IconName; label: string; value: string | null }[] = [
    {
      icon: 'stethoscope',
      label: 'Specialty',
      value: [humanize(doctor.specialty), doctor.sub_specialty].filter(Boolean).join(', ') || null,
    },
    { icon: 'note', label: 'Qualifications', value: doctor.qualifications ?? null },
    {
      icon: 'clock',
      label: 'Experience',
      value: doctor.years_experience != null ? `${doctor.years_experience} ${doctor.years_experience === 1 ? 'year' : 'years'}` : null,
    },
    {
      icon: 'shield',
      label: 'Registration',
      value: [doctor.registration_number, doctor.registration_council].filter(Boolean).join(' · ') || null,
    },
    { icon: 'location', label: 'Practice', value: [doctor.hospital, doctor.department].filter(Boolean).join(' · ') || null },
    { icon: 'video', label: 'Consultations', value: doctor.consultation_types?.map(consultationLabel).join(', ') || null },
    { icon: 'globe', label: 'Languages', value: doctor.languages?.join(', ') || null },
  ];

  return (
    <>
      <ScrollView style={{ maxHeight: height * 0.72, flexShrink: 1 }} contentContainerStyle={{ gap: 14, paddingBottom: 4 }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
          <Avatar name={name} size={64} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text variant="heading">{name}</Text>
            <Text variant="caption" color={colors.muted}>
              {doctor.email}
            </Text>
            <View style={{ flexDirection: 'row' }}>{statusChip(doctor)}</View>
          </View>
        </View>

        {/* While writing a rejection, only the form shows, so it stays above the keyboard. */}
        {rejecting ? null : (
        <View style={{ backgroundColor: '#F6F8FC', borderRadius: 22, padding: 6 }}>
          {facts.map((f, i) => (
            <View
              key={f.label}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                paddingVertical: 10,
                paddingHorizontal: 10,
                borderTopWidth: i === 0 ? 0 : 1,
                borderTopColor: '#E9EDF4',
              }}
            >
              <View style={{ width: 34, height: 34, borderRadius: 12, backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={f.icon} size={16} color={colors['blue-deep']} />
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="caption" color={colors.muted}>
                  {f.label}
                </Text>
                <Text variant="bodyMedium" color={f.value ? colors.ink : colors.subtle}>
                  {f.value ?? 'Not given'}
                </Text>
              </View>
            </View>
          ))}
        </View>
        )}

        {rejecting ? null : doctor.certificate_document_id ? (
          <Button
            title="Open registration certificate"
            variant="secondary"
            icon={<Icon name="document" size={18} color={colors.ink} />}
            loading={opening}
            onPress={() => void openCertificate()}
            accessibilityHint="Opens the certificate the doctor uploaded"
            testID="review-open-certificate"
          />
        ) : (
          <View style={{ flexDirection: 'row', gap: 10, padding: 14, borderRadius: 18, backgroundColor: colors['today-soft'] }}>
            <Icon name="alert" size={18} color={colors.today} />
            <Text variant="label" color={colors.today} style={{ flex: 1 }}>
              No certificate uploaded. Ask the doctor for one before approving.
            </Text>
          </View>
        )}

        {doctor.verification_status === 'rejected' && doctor.rejection_reason ? (
          <View style={{ gap: 4, padding: 14, borderRadius: 18, backgroundColor: colors['urgent-soft'] }}>
            <Text variant="label" color={colors.urgent}>
              Reason sent to the doctor
            </Text>
            <Text variant="body" color={colors.ink}>
              {doctor.rejection_reason}
            </Text>
          </View>
        ) : null}

        {error || approve.error || reject.error ? (
          <Text variant="label" color={colors.urgent} accessibilityLiveRegion="assertive">
            {error ?? approve.error?.message ?? reject.error?.message}
          </Text>
        ) : null}

        {isPending && !rejecting ? (
          <View style={{ gap: 10 }}>
            <Button
              title={`Approve ${name.split(' ').slice(0, 2).join(' ')}`}
              icon={<Icon name="check" size={18} color="#FFFFFF" strokeWidth={2.4} />}
              loading={approve.isPending}
              disabled={busy}
              onPress={() =>
                approve.mutate(doctor.id, {
                  onSuccess: () => onDone(`${name} is approved. We’ve emailed them, and patients can book them now.`),
                })
              }
              testID="review-approve"
            />
            <Button title="Reject" variant="ghost" disabled={busy} onPress={() => setRejecting(true)} testID="review-reject" />
          </View>
        ) : null}

        {isPending && rejecting ? (
          <View style={{ gap: 10 }}>
            <TextField
              label="What needs fixing?"
              helper="The doctor gets this in an email and sees it in the app, so say what to change."
              value={reason}
              onChangeText={setReason}
              multiline
              maxLength={500}
              placeholder="For example: the certificate photo is blurry. Please upload a clearer one."
              autoFocus
              testID="review-reason"
            />
            <Button
              title="Send rejection"
              variant="inverse"
              loading={reject.isPending}
              disabled={busy || trimmed.length < 5}
              onPress={() =>
                reject.mutate(
                  { id: doctor.id, reason: trimmed },
                  { onSuccess: () => onDone(`${name} was not approved. We’ve emailed them your reason.`) },
                )
              }
              testID="review-send-rejection"
            />
            <Button title="Back" variant="ghost" disabled={busy} onPress={() => setRejecting(false)} />
          </View>
        ) : null}
      </ScrollView>
    </>
  );
}
