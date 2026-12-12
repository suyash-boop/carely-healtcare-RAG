import * as DocumentPicker from 'expo-document-picker';
import { Platform } from 'react-native';

import { errorMessage, type Schemas } from '@/lib/api/client';
import { filePart, uploadForm } from '@/lib/api/upload';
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

  const { data, error } = await uploadForm<UploadedDocument>('/documents', () => {
    const form = new FormData();
    if (Platform.OS === 'web' && asset.file) {
      form.append('file', asset.file, asset.name);
    } else {
      form.append('file', filePart(asset.uri, asset.name, asset.mimeType ?? 'application/octet-stream'));
    }
    form.append('kind', kind);
    return form;
  });
  if (!data) throw new Error(errorMessage(error, i18n.t('records:uploadFailedTryAgain')));
  return data;
}
