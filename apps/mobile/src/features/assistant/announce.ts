import { AccessibilityInfo } from 'react-native';

import { splitCitations, type ChatMessage } from './stream';

/**
 * The reply as a screen reader should say it: citation markers ([S1], [R2]) dropped and
 * whitespace tidied. Exported for tests.
 */
export function spokenReply(message: Pick<ChatMessage, 'content'>): string {
  return splitCitations(message.content)
    .map((p) => ('text' in p ? p.text : ''))
    .join('')
    .replace(/\s+([.,;:!?])/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Tells a screen reader (VoiceOver / TalkBack) that the assistant has replied, without moving
 * focus. Queued behind whatever is being read now, so it's polite. Does nothing when no
 * screen reader is on.
 */
export function announceReply(message: Pick<ChatMessage, 'content'>, wrap: (text: string) => string = (text) => text) {
  const text = spokenReply(message);
  if (!text) return;
  // react-native-web only has the plain version (and it does nothing).
  if (typeof AccessibilityInfo.announceForAccessibilityWithOptions === 'function') {
    AccessibilityInfo.announceForAccessibilityWithOptions(wrap(text), { queue: true });
  } else {
    AccessibilityInfo.announceForAccessibility?.(wrap(text));
  }
}
