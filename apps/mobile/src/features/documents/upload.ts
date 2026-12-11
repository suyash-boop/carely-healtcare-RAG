import * as DocumentPicker from 'expo-document-picker';
import { Platform } from 'react-native';

import { api, errorMessage, type Schemas } from '@/lib/api/client';
import { i18n } from '@/lib/i18n';

export type UploadedDocument = Schemas['DocumentOut'];

/** Opens the file picker (PDF or photo) and uploads the chosen file. Returns null if cancelled. */
export async function pickAndUpload(kind: 'registration_certificate' | 'profile_photo' | 'report'): Promise<UploadedDocument | null> {
  const picked = await DocumentPicker.getDocumentAsync({
    type: ['application/pdf', 'image/*'],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (picked.canceled || !picked.assets[0]) return null;
  const asset = picked.assets[0];

  const form = new FormData();
  if (Platform.OS === 'web' && asset.file) {
    form.append('file', asset.file, asset.name);
  } else {
    // React Native's FormData accepts a { uri, name, type } descriptor for files.
    form.append('file', { uri: asset.uri, name: asset.name, type: asset.mimeType ?? 'application/octet-stream' } as unknown as Blob);
  }
  form.append('kind', kind);

  const { data, error } = await api.POST('/documents', {
    body: form as never,
    bodySerializer: (body) => body as unknown as FormData,
  });
  if (!data) throw new Error(errorMessage(error, i18n.t('records:uploadFailedTryAgain')));
  return data;
}
