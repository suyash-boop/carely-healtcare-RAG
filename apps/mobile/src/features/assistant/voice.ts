import {
  createAudioPlayer,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
  type AudioPlayer,
} from 'expo-audio';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Linking, Platform } from 'react-native';

import { apiBaseUrl } from '@/lib/api/base-url';
import { i18n } from '@/lib/i18n';
import { api, errorMessage, type Schemas } from '@/lib/api/client';
import { filePart, uploadForm } from '@/lib/api/upload';

import type { ChatMessage } from './stream';

/** Longest question we send: the speech service takes up to 30 seconds at a time. */
export const MAX_SECONDS = 30;

export type VoiceState = 'idle' | 'recording' | 'transcribing';

async function upload(uri: string, durationMs: number): Promise<{ text: string; language: string | null }> {
  // On the web the recording is a blob: URL, read once so a retry can send it again.
  const blob = Platform.OS === 'web' ? await (await fetch(uri)).blob() : null;
  const { data, error } = await uploadForm<Schemas['TranscriptOut']>('/assistant/transcribe', () => {
    const form = new FormData();
    if (blob) {
      form.append('file', blob, 'question.webm');
    } else {
      form.append('file', filePart(uri, 'question.m4a', 'audio/m4a'));
    }
    form.append('duration_ms', String(Math.round(durationMs)));
    return form;
  });
  if (!data) throw new Error(errorMessage(error, i18n.t('assistant:voice.notHeard')));
  return data;
}

/**
 * Records a spoken question and turns it into text. Recording stops by itself at 30
 * seconds. `onText` gets the words and the language they were spoken in.
 */
export function useVoiceQuestion(onText: (text: string, language: string | null) => void) {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recording = useAudioRecorderState(recorder, 200);
  const [state, setState] = useState<VoiceState>('idle');
  const [error, setError] = useState<string | null>(null);
  const startedAt = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const finish = useRef<(send: boolean) => Promise<void>>(async () => {});

  // Kept in a ref so the 30-second timer always finishes with the latest state.
  useEffect(() => {
    finish.current = async (send: boolean) => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      if (state !== 'recording') return;
      const durationMs = Date.now() - startedAt.current;
      try {
        await recorder.stop();
      } finally {
        void setAudioModeAsync({ allowsRecording: false });
      }
      const uri = recorder.uri;
      if (!send || !uri) {
        setState('idle');
        return;
      }
      if (durationMs < 600) {
        setState('idle');
        setError(i18n.t('assistant:voice.tooShort'));
        return;
      }
      setState('transcribing');
      try {
        const { text, language } = await upload(uri, Math.min(durationMs, MAX_SECONDS * 1000));
        setState('idle');
        onText(text, language);
      } catch (e) {
        setState('idle');
        setError(e instanceof Error ? e.message : i18n.t('assistant:voice.notHeard'));
      }
    };
  });

  const start = useCallback(async () => {
    setError(null);
    const permission = await requestRecordingPermissionsAsync();
    if (!permission.granted) {
      setError(i18n.t('assistant:voice.noPermission'));
      // Once someone taps "Don't allow", the phone stops asking; offer the settings page.
      if (!permission.canAskAgain && Platform.OS !== 'web') {
        Alert.alert(i18n.t('assistant:voice.permissionTitle'), i18n.t('assistant:voice.noPermission'), [
          { text: i18n.t('common:cancel'), style: 'cancel' },
          { text: i18n.t('assistant:voice.openSettings'), onPress: () => void Linking.openSettings() },
        ]);
      }
      return;
    }
    try {
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
    } catch {
      setError(i18n.t('assistant:voice.micFailed'));
      return;
    }
    startedAt.current = Date.now();
    setState('recording');
    timer.current = setTimeout(() => void finish.current(true), MAX_SECONDS * 1000);
  }, [recorder]);

  const stop = useCallback(() => void finish.current(true), []);
  const cancel = useCallback(() => void finish.current(false), []);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  return {
    state,
    error,
    clearError: () => setError(null),
    seconds: Math.floor((recording.durationMillis ?? 0) / 1000),
    start,
    stop,
    cancel,
  };
}

export type SpeechState = { id: string; phase: 'loading' | 'playing' } | null;

/** Stops a player and frees it. On phones, `remove()` alone frees the player but lets
 * the sound that's already playing carry on, so pause it first. */
function silence(p: AudioPlayer | null) {
  if (!p) return;
  try {
    p.pause();
  } catch {
    // Already released; nothing is playing.
  }
  p.remove();
}

/** Reads replies aloud, one at a time. Audio is made once on the server and reused. */
export function useReadAloud() {
  const [current, setCurrent] = useState<SpeechState>(null);
  const [error, setError] = useState<string | null>(null);
  const player = useRef<AudioPlayer | null>(null);
  const request = useRef(0);

  const stop = useCallback(() => {
    request.current += 1;
    silence(player.current);
    player.current = null;
    setCurrent(null);
  }, []);

  const play = useCallback(
    async (message: ChatMessage) => {
      stop();
      const mine = request.current;
      setError(null);
      setCurrent({ id: message.id, phase: 'loading' });
      const { data, error: err } = await api.POST('/assistant/messages/{message_id}/speech', {
        params: { path: { message_id: message.id } },
      });
      if (mine !== request.current) return;
      if (!data) {
        setCurrent(null);
        setError(errorMessage(err, i18n.t('assistant:voice.readFailed')));
        return;
      }
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
      // Stop may have been pressed while the audio mode was switching.
      if (mine !== request.current) return;
      const p = createAudioPlayer(`${apiBaseUrl}${data.url}`);
      player.current = p;
      p.addListener('playbackStatusUpdate', (s) => {
        if (s.didJustFinish && player.current === p) stop();
      });
      p.play();
      setCurrent({ id: message.id, phase: 'playing' });
    },
    [stop],
  );

  const toggle = useCallback(
    (message: ChatMessage) => (current?.id === message.id ? stop() : void play(message)),
    [current, play, stop],
  );

  // Leaving the chat stops any reply being read out.
  useEffect(() => () => silence(player.current), []);

  return { current, error, clearError: () => setError(null), play, stop, toggle };
}
