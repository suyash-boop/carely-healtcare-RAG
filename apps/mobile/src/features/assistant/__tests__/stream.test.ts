jest.mock('expo/fetch', () => ({ fetch: jest.fn() }));
jest.mock('@/lib/api/client', () => ({ refreshSession: jest.fn() }));
jest.mock('@/features/auth/session-store', () => ({ useSession: { getState: () => ({ accessToken: 't' }) } }));

// The mocks above must be registered before the module under test loads.
// eslint-disable-next-line import/first
import { parseEvents, splitCitations } from '../stream';

describe('parseEvents', () => {
  it('reads complete events and keeps the unfinished tail', () => {
    const buf =
      'event: status\ndata: {"stage": "writing"}\n\n' +
      'event: delta\ndata: {"text": "Fast for 10"}\n\n' +
      'event: delta\ndata: {"text": " hou';
    const { events, rest } = parseEvents(buf);
    expect(events).toEqual([
      { type: 'status', stage: 'writing' },
      { type: 'delta', text: 'Fast for 10' },
    ]);
    expect(rest).toBe('event: delta\ndata: {"text": " hou');
  });

  it('wraps saved messages', () => {
    const { events } = parseEvents('event: done\ndata: {"id": "m1", "kind": "answer"}\n\n');
    expect(events).toEqual([{ type: 'done', message: { id: 'm1', kind: 'answer' } }]);
  });
});

describe('splitCitations', () => {
  it('separates source labels from the text', () => {
    expect(splitCitations('Fast for 10 hours [S1]. Water is fine [S1][R2].')).toEqual([
      { text: 'Fast for 10 hours ' },
      { label: 'S1' },
      { text: '. Water is fine ' },
      { label: 'S1' },
      { label: 'R2' },
      { text: '.' },
    ]);
  });
});
