import { AccessibilityInfo } from 'react-native';

import { announceReply, spokenReply } from '../announce';

describe('spokenReply', () => {
  it('drops citation markers and tidies the spaces they leave', () => {
    expect(spokenReply({ content: 'Paracetamol can upset the stomach [S1]. Rarely it harms the liver [S2][R1].' })).toBe(
      'Paracetamol can upset the stomach. Rarely it harms the liver.',
    );
  });
});

describe('announceReply', () => {
  it('queues the reply for the screen reader, so it is polite', () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions').mockImplementation(() => undefined);
    announceReply({ content: 'Drink plenty of water [S1].' }, (text) => `Care assistant replied: ${text}`);
    expect(announce).toHaveBeenCalledWith('Care assistant replied: Drink plenty of water.', { queue: true });
    announce.mockRestore();
  });

  it('says nothing for an empty reply', () => {
    const announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibilityWithOptions').mockImplementation(() => undefined);
    announceReply({ content: '[S1]' });
    expect(announce).not.toHaveBeenCalled();
    announce.mockRestore();
  });
});
