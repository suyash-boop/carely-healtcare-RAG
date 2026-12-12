import * as ImagePicker from 'expo-image-picker';
import { useCallback, useState } from 'react';
import { Platform } from 'react-native';

import { api, errorMessage } from '@/lib/api/client';
import { deviceFile } from '@/lib/api/device-file';
import { i18n } from '@/lib/i18n';

/** Photos per message: the server takes up to three. */
export const MAX_PHOTOS = 3;

export type AttachedPhoto = {
  key: string;
  /** Local preview, shown while it uploads. */
  uri: string;
  status: 'uploading' | 'ready' | 'failed';
  id?: string;
  error?: string;
};

async function upload(asset: ImagePicker.ImagePickerAsset): Promise<string> {
  const form = new FormData();
  const type = asset.mimeType ?? 'image/jpeg';
  const name = asset.fileName ?? `photo.${type.split('/')[1] ?? 'jpg'}`;
  if (Platform.OS === 'web' && asset.file) {
    form.append('file', asset.file, name);
  } else {
    form.append('file', deviceFile(asset.uri, name, type));
  }
  const { data, error } = await api.POST('/assistant/attachments', {
    body: form as never,
    bodySerializer: (b) => b as unknown as FormData,
  });
  if (!data) throw new Error(errorMessage(error, i18n.t('assistant:photos.failed')));
  return data.id;
}

/**
 * Photos waiting to go with the next message. Each uploads as soon as it's picked, so
 * sending is quick; the message carries their ids.
 */
export function useAttachedPhotos() {
  const [photos, setPhotos] = useState<AttachedPhoto[]>([]);
  const [error, setError] = useState<string | null>(null);

  const add = useCallback(
    async (source: 'camera' | 'library') => {
      setError(null);
      const room = MAX_PHOTOS - photos.length;
      if (room <= 0) {
        setError(i18n.t('assistant:photos.limit', { count: MAX_PHOTOS }));
        return;
      }
      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ['images'],
        quality: 0.7, // smaller uploads; still sharp enough to read a strip or a report
        allowsMultipleSelection: source === 'library' && room > 1,
        selectionLimit: room,
      };
      let result: ImagePicker.ImagePickerResult;
      if (source === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          setError(i18n.t('assistant:photos.noCamera'));
          return;
        }
        result = await ImagePicker.launchCameraAsync(options);
      } else {
        result = await ImagePicker.launchImageLibraryAsync(options);
      }
      if (result.canceled) return;

      const picked = result.assets.slice(0, room).map((asset, i) => ({
        asset,
        photo: { key: `${Date.now()}-${i}`, uri: asset.uri, status: 'uploading' as const },
      }));
      setPhotos((xs) => [...xs, ...picked.map((p) => p.photo)]);
      await Promise.all(
        picked.map(async ({ asset, photo }) => {
          try {
            const id = await upload(asset);
            setPhotos((xs) => xs.map((x) => (x.key === photo.key ? { ...x, status: 'ready', id } : x)));
          } catch (e) {
            const message = e instanceof Error ? e.message : i18n.t('assistant:photos.failed');
            setPhotos((xs) => xs.map((x) => (x.key === photo.key ? { ...x, status: 'failed', error: message } : x)));
            setError(message);
          }
        }),
      );
    },
    [photos.length],
  );

  const remove = useCallback((key: string) => setPhotos((xs) => xs.filter((x) => x.key !== key)), []);
  const clear = useCallback(() => {
    setPhotos([]);
    setError(null);
  }, []);

  const ready = photos.filter((p) => p.status === 'ready' && p.id).map((p) => p.id!);
  const uploading = photos.some((p) => p.status === 'uploading');

  return { photos, ready, uploading, error, clearError: () => setError(null), add, remove, clear };
}
