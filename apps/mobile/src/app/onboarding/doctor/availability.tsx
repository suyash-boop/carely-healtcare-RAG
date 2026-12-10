import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { FormScreen } from '@/components/layout/form-screen';
import { LoadingScreen } from '@/components/layout/loading-screen';
import { ChoiceChips } from '@/components/ui/choice-chips';
import { TextField } from '@/components/ui/text-field';
import { useSession } from '@/features/auth/session-store';
import {
  DOCTOR_ONBOARDING_KEY,
  useDoctorOnboarding,
  useDoctorStep,
  type DoctorOnboarding,
} from '@/features/onboarding/doctor-steps';
import { api, errorMessage } from '@/lib/api/client';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((label, i) => ({ value: String(i), label }));
const SLOTS = [10, 15, 20, 30, 45, 60].map((m) => ({ value: String(m), label: `${m} min` }));
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** "930" -> "09:30" as people type. */
function formatTime(raw: string): string {
  const d = raw.replace(/\D/g, '').slice(0, 4);
  if (d.length <= 2) return d;
  return `${d.slice(0, 2)}:${d.slice(2)}`;
}

export default function DoctorAvailability() {
  const { data } = useDoctorOnboarding();
  if (!data) return <LoadingScreen />;
  return <AvailabilityForm data={data} />;
}

function AvailabilityForm({ data }: { data: DoctorOnboarding }) {
  const queryClient = useQueryClient();
  const { run, busy, error, setError, progress } = useDoctorStep('availability');
  const first = data.weekly_hours[0];
  const [days, setDays] = useState<string[]>(
    data.weekly_hours.length ? data.weekly_hours.map((h) => String(h.weekday)) : ['0', '1', '2', '3', '4'],
  );
  const [start, setStart] = useState(first?.start ?? '09:00');
  const [end, setEnd] = useState(first?.end ?? '13:00');
  const [slot, setSlot] = useState(String(data.slot_minutes ?? 15));

  const startError = start && !TIME.test(start) ? 'Use 24-hour time, e.g. 09:00.' : undefined;
  const endError = end && !TIME.test(end) ? 'Use 24-hour time, e.g. 17:30.' : TIME.test(start) && TIME.test(end) && start >= end ? 'Must be after the start time.' : undefined;

  const submit = () => {
    if (!days.length) return setError('Choose at least one day.');
    if (!TIME.test(start) || !TIME.test(end) || start >= end) return setError('Check your start and end times.');
    const weekly_hours = [...days].sort().map((d) => ({ weekday: Number(d), start, end }));
    return run(
      () => api.PUT('/doctor/onboarding/availability', { body: { weekly_hours, slot_minutes: Number(slot) as 15 } }),
      async () => {
        const { data: submitted, error: submitError } = await api.POST('/doctor/onboarding/submit');
        if (!submitted) {
          setError(errorMessage(submitError));
          return;
        }
        queryClient.setQueryData(DOCTOR_ONBOARDING_KEY, submitted);
        const { data: me } = await api.GET('/me');
        if (me) useSession.getState().setUser(me);
        router.replace('/onboarding/doctor/status');
      },
    );
  };

  return (
    <FormScreen
      title="When can patients book you?"
      subtitle="Your usual weekly hours. You can block out leave later."
      step={progress}
      primary={{ title: 'Send for verification', onPress: submit, loading: busy }}
      error={error}
    >
      <ChoiceChips multiple label="Days" choices={DAYS} value={days} onChange={setDays} />
      <View style={{ flexDirection: 'row', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <TextField label="From" placeholder="09:00" keyboardType="number-pad" value={start} onChangeText={(t) => setStart(formatTime(t))} error={startError} />
        </View>
        <View style={{ flex: 1 }}>
          <TextField label="To" placeholder="13:00" keyboardType="number-pad" value={end} onChangeText={(t) => setEnd(formatTime(t))} error={endError} />
        </View>
      </View>
      <ChoiceChips label="Length of each appointment" choices={SLOTS} value={slot} onChange={setSlot} />
    </FormScreen>
  );
}
