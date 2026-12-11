import { citeNumber, kindLabel, sortEscalations } from '../format';

const esc = (id: string, kind: 'emergency' | 'asked_doctor' | 'unanswered', created_at: string, status: 'open' | 'handled' = 'open') => ({
  id,
  kind,
  status,
  created_at,
});

describe('sortEscalations', () => {
  it('puts emergencies first, then requests for a doctor, then unanswered, newest first', () => {
    const sorted = sortEscalations([
      esc('a', 'unanswered', '2026-12-11T10:00:00Z'),
      esc('b', 'asked_doctor', '2026-12-11T09:00:00Z'),
      esc('c', 'emergency', '2026-12-11T08:00:00Z'),
      esc('d', 'emergency', '2026-12-11T11:00:00Z'),
    ]);
    expect(sorted.map((e) => e.id)).toEqual(['d', 'c', 'b', 'a']);
  });

  it('puts handled alerts after open ones', () => {
    const sorted = sortEscalations([esc('a', 'emergency', '2026-12-11T10:00:00Z', 'handled'), esc('b', 'unanswered', '2026-12-11T09:00:00Z')]);
    expect(sorted.map((e) => e.id)).toEqual(['b', 'a']);
  });

  it('does not change the list it was given', () => {
    const xs = [esc('a', 'unanswered', '1'), esc('b', 'emergency', '2')];
    sortEscalations(xs);
    expect(xs.map((e) => e.id)).toEqual(['a', 'b']);
  });
});

describe('citeNumber', () => {
  const sources = [{ label: 'R3' }, { label: 'S1' }];
  it('numbers sources from 1 in the order given', () => {
    expect(citeNumber('R3', sources)).toBe(1);
    expect(citeNumber('S1', sources)).toBe(2);
  });
  it('is 0 for a label that is not a source', () => {
    expect(citeNumber('R9', sources)).toBe(0);
  });
});

describe('kindLabel', () => {
  it('turns a code into words', () => {
    expect(kindLabel('drug_interaction')).toBe('Drug interaction');
    expect(kindLabel('')).toBe('Check');
  });
});
