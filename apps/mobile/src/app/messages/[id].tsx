import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, ScrollView, View, type ScrollViewInstance } from 'react-native';
// Edge-to-edge Android doesn't resize for the keyboard; this lifts the composer itself.
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { MeshBackground } from '@/components/ui/mesh-background';
import { Text } from '@/components/ui/text';
import { newLocalId, useReplyDraft, useSendMessage, useSide, useThread, type ReplyDraft } from '@/features/messages/api';
import { Composer, ConversationStart, DraftButton, DraftSources, EmptyState, MessageBubble } from '@/features/messages/components';
import { ErrorNote } from '@/features/visits/components';
import { colors } from '@/theme/tokens';

export default function Conversation() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation(['messages', 'common']);
  const insets = useSafeAreaInsets();
  const side = useSide();
  const thread = useThread(id);
  const send = useSendMessage(id);
  const replyDraft = useReplyDraft(id);
  const [text, setText] = useState('');
  // The copilot's draft now in the box; its id goes with the message so the draft is linked.
  const [aiDraft, setAiDraft] = useState<ReplyDraft | null>(null);
  const scroll = useRef<ScrollViewInstance>(null);

  const other = thread.data?.thread;
  const messages = thread.data?.messages ?? [];
  const back = () => (router.canGoBack() ? router.back() : router.replace('/messages'));

  const change = (v: string) => {
    setText(v);
    if (!v.trim()) setAiDraft(null);
  };

  const submit = () => {
    const body = text.trim();
    if (!body) return;
    const used = aiDraft;
    setText('');
    setAiDraft(null);
    send.mutate(
      { body, draftId: used?.id ?? null, localId: newLocalId() },
      {
        // Put it back so nothing typed is lost.
        onError: () => {
          setText(body);
          setAiDraft(used);
        },
      },
    );
  };

  const draft = () => {
    replyDraft.mutate(undefined, {
      onSuccess: (d) => {
        setText(d.text);
        setAiDraft(d);
      },
    });
  };

  return (
    <View style={{ flex: 1 }}>
      <MeshBackground variant={side === 'doctor' ? 'clinic' : 'patient'} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <View style={{ paddingTop: insets.top + 8, paddingHorizontal: 16, paddingBottom: 6, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <IconButton icon="back" label={t('common:back')} size={44} onPress={back} testID="thread-back" />
          {other ? (
            <>
              <Avatar name={other.other_name} size={42} decorative />
              <View style={{ flex: 1 }}>
                <Text variant="subheading" numberOfLines={1} accessibilityRole="header">
                  {other.other_name}
                </Text>
                {other.other_detail ? (
                  <Text variant="caption" numberOfLines={1}>
                    {other.other_detail}
                  </Text>
                ) : null}
              </View>
            </>
          ) : (
            <View style={{ flex: 1 }}>
              <Text variant="subheading" accessibilityRole="header">
                {t('title')}
              </Text>
            </View>
          )}
        </View>

        {thread.isError && !thread.data ? (
          <View style={{ flex: 1, justifyContent: 'center', paddingHorizontal: 20 }}>
            <EmptyState
              icon="alert"
              title={t('openError')}
              body={thread.error.message}
              action={<Button title={t('common:tryAgain')} variant="secondary" size="md" onPress={() => void thread.refetch()} />}
            />
          </View>
        ) : (
          <ScrollView
            ref={scroll}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
            contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 14, gap: 4 }}
          >
            {!other ? (
              <ActivityIndicator color={colors.blue} style={{ marginTop: 40 }} />
            ) : (
              <ConversationStart
                name={other.other_name}
                detail={other.other_detail}
                note={t(side === 'doctor' ? 'startNoteDoctor' : 'startNotePatient', { name: other.other_name })}
              />
            )}
            {messages.map((m, i) => {
              const prev = messages[i - 1];
              const next = messages[i + 1];
              const lastOfRun = !next || next.mine !== m.mine;
              return (
                <View key={m.id} style={{ marginTop: !prev || prev.mine !== m.mine ? 12 : 0 }}>
                  <MessageBubble
                    message={m}
                    name={other?.other_name ?? ''}
                    showAvatar={lastOfRun}
                    showTime={lastOfRun || next.time_label !== m.time_label}
                  />
                </View>
              );
            })}
          </ScrollView>
        )}

        <View style={{ paddingHorizontal: 16, gap: 8 }}>
          <ErrorNote message={send.error?.message ?? replyDraft.error?.message} />
          {side === 'doctor' && other ? (
            aiDraft ? (
              <DraftSources
                draft={aiDraft}
                onDiscard={() => {
                  setAiDraft(null);
                  setText('');
                }}
              />
            ) : (
              <DraftButton onPress={draft} loading={replyDraft.isPending} />
            )
          ) : null}
        </View>
        <Composer
          value={text}
          onChange={change}
          onSend={submit}
          disabled={!other}
          bottom={Math.max(insets.bottom, 12)}
          ai={aiDraft != null}
        />
      </KeyboardAvoidingView>
    </View>
  );
}
