import { zodResolver } from '@hookform/resolvers/zod';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { ActivityIndicator, View } from 'react-native';
import { z } from 'zod';

import { Icon } from '@/components/icons/icon';
import { FormScreen } from '@/components/layout/form-screen';
import { LoadingScreen } from '@/components/layout/loading-screen';
import { PressableScale } from '@/components/ui/pressable-scale';
import { Text } from '@/components/ui/text';
import { TextField } from '@/components/ui/text-field';
import { pickAndUpload } from '@/features/documents/upload';
import { useDoctorOnboarding, useDoctorStep, type DoctorOnboarding } from '@/features/onboarding/doctor-steps';
import { api } from '@/lib/api/client';
import { colors } from '@/theme/tokens';

const schema = z.object({
  registration_number: z.string().trim().min(3, 'Enter your registration number.').max(40),
  registration_council: z.string().trim().min(2, 'Enter the council that registered you.').max(120),
});
type Form = z.infer<typeof schema>;

export default function DoctorRegistration() {
  const { data } = useDoctorOnboarding();
  if (!data) return <LoadingScreen />;
  return <RegistrationForm data={data} />;
}

function RegistrationForm({ data }: { data: DoctorOnboarding }) {
  const { run, busy, error, setError, progress } = useDoctorStep('registration');
  const [certificate, setCertificate] = useState<{ id: string; name: string } | null>(
    data.certificate_document_id ? { id: data.certificate_document_id, name: 'Certificate uploaded' } : null,
  );
  const [uploading, setUploading] = useState(false);

  const { control, handleSubmit } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: {
      registration_number: data.registration_number ?? '',
      registration_council: data.registration_council ?? '',
    },
  });

  const upload = async () => {
    setError(null);
    setUploading(true);
    try {
      const doc = await pickAndUpload('registration_certificate');
      if (doc) setCertificate({ id: doc.id, name: doc.filename });
    } catch (e) {
      setError(e instanceof Error ? e.message : "The file couldn't be uploaded.");
    } finally {
      setUploading(false);
    }
  };

  const submit = handleSubmit((f) => {
    if (!certificate) {
      setError('Upload a photo or PDF of your registration certificate.');
      return;
    }
    return run(() =>
      api.PUT('/doctor/onboarding/registration', {
        body: { ...f, certificate_document_id: certificate.id },
      }),
    );
  });

  return (
    <FormScreen
      title="Your medical registration"
      subtitle="We check this before you can see any patient information."
      step={progress}
      primary={{ title: 'Continue', onPress: submit, loading: busy }}
      error={error}
    >
      <Controller
        control={control}
        name="registration_number"
        render={({ field, fieldState }) => (
          <TextField label="Registration number" placeholder="e.g. MMC-123456" autoCapitalize="characters" value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} />
        )}
      />
      <Controller
        control={control}
        name="registration_council"
        render={({ field, fieldState }) => (
          <TextField label="Registering council" placeholder="e.g. Maharashtra Medical Council" autoCapitalize="words" value={field.value} onChangeText={field.onChange} onBlur={field.onBlur} error={fieldState.error?.message} />
        )}
      />

      <View style={{ gap: 8 }}>
        <Text variant="label">Registration certificate</Text>
        <PressableScale
          onPress={upload}
          disabled={uploading}
          accessibilityRole="button"
          accessibilityLabel={certificate ? `Certificate: ${certificate.name}. Tap to replace.` : 'Upload certificate'}
          pressedScale={0.98}
          style={{
            borderRadius: 20,
            borderWidth: 1.5,
            borderStyle: certificate ? 'solid' : 'dashed',
            borderColor: certificate ? colors.mint : '#B9C2D3',
            backgroundColor: certificate ? colors['mint-soft'] : 'rgba(255,255,255,0.7)',
            padding: 18,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 14,
          }}
        >
          <View
            style={{
              width: 48,
              height: 48,
              borderRadius: 16,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: certificate ? colors.mint : colors['blue-soft'],
            }}
          >
            {uploading ? (
              <ActivityIndicator color={colors['blue-deep']} />
            ) : (
              <Icon name={certificate ? 'check' : 'document'} size={22} color={certificate ? '#FFFFFF' : colors['blue-deep']} strokeWidth={2.2} />
            )}
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="subheading" numberOfLines={1}>
              {uploading ? 'Uploading…' : certificate ? certificate.name : 'Upload certificate'}
            </Text>
            <Text variant="caption" color={certificate ? colors['mint-deep'] : colors.muted}>
              {certificate ? 'Tap to replace' : 'PDF or photo, up to 10 MB'}
            </Text>
          </View>
        </PressableScale>
      </View>
    </FormScreen>
  );
}
