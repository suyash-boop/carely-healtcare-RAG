import { File } from 'expo-file-system';

/**
 * A form-data part for a file on the phone (a recording, photo or picked document).
 *
 * The app's fetch is Expo's (from SDK 58), which can't send React Native's
 * `{ uri, name, type }` file parts ("Unsupported FormDataPart implementation"). It does
 * send any part with a `bytes()` method, using its `name` and `type` for the part's
 * headers, so this reads the file only when the request is sent.
 */
export function deviceFile(uri: string, name: string, type: string): Blob {
  return { name, type, bytes: () => new File(uri).bytes() } as unknown as Blob;
}
