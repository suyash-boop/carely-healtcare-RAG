import {
  ageSex,
  allergyMatch,
  allergyState,
  doctorShortName,
  durationLabel,
  listOf,
  rangeLabel,
  rangePosition,
  railSpan,
} from '../format';

describe('ageSex', () => {
  it('joins what is known', () => {
    expect(ageSex({ age: 54, sex: 'female' })).toBe('54, Female');
    expect(ageSex({ age: null, sex: 'male' })).toBe('Male');
    expect(ageSex({ age: null, sex: null })).toBe('');
  });
});

describe('allergyState', () => {
  it('puts severe allergies first and flags them', () => {
    const s = allergyState({
      no_known_allergies: false,
      allergies: [
        { substance: 'Dust', severity: 'mild' },
        { substance: 'Penicillin', severity: 'anaphylaxis' },
      ],
    });
    expect(s).toEqual({ kind: 'allergies', text: 'Allergic to Penicillin and Dust', severe: true });
  });
  it('tells "none" apart from "never asked"', () => {
    expect(allergyState({ allergies: [], no_known_allergies: true }).kind).toBe('none');
    expect(allergyState({ allergies: [], no_known_allergies: false }).kind).toBe('unknown');
  });
});

describe('listOf', () => {
  it('reads like a sentence', () => {
    expect(listOf(['a'])).toBe('a');
    expect(listOf(['a', 'b', 'c'])).toBe('a, b and c');
  });
});

describe('allergyMatch', () => {
  const penicillin = [{ substance: 'Penicillins', severity: 'severe' }];
  it('matches a drug class by word stem', () => {
    const amox = { name: 'Amoxicillin 500 mg capsule', generic_name: 'Amoxicillin', drug_class: 'Penicillin antibiotic' };
    expect(allergyMatch(amox, penicillin)?.substance).toBe('Penicillins');
  });
  it('matches the generic name', () => {
    expect(allergyMatch({ name: 'Ibuprofen 400 mg tablet' }, [{ substance: 'Ibuprofen', severity: 'mild' }])).not.toBeNull();
  });
  it('leaves unrelated medicines alone', () => {
    expect(allergyMatch({ name: 'Metformin 500 mg tablet', drug_class: 'Diabetes (biguanide)' }, penicillin)).toBeNull();
    expect(allergyMatch({ name: 'Glimepiride', drug_class: 'Diabetes (sulfonylurea)' }, [{ substance: 'Sulfa drugs', severity: 'severe' }])).toBeNull();
  });
});

describe('ranges', () => {
  it('labels two- and one-sided ranges', () => {
    expect(rangeLabel(4, 5.6, '%')).toBe('4 to 5.6 %');
    expect(rangeLabel(null, 100, 'mg/dL')).toBe('Below 100 mg/dL');
    expect(rangeLabel(40, null, 'mg/dL')).toBe('Above 40 mg/dL');
  });
  it('puts the typical range in the middle half of the bar', () => {
    expect(rangePosition(4, 4, 5.6)).toBeCloseTo(0.25);
    expect(rangePosition(5.6, 4, 5.6)).toBeCloseTo(0.75);
    expect(rangePosition(100, null, 100)).toBeCloseTo(0.5);
    expect(rangePosition(1000, 4, 5.6)).toBeCloseTo(0.97);
  });
});

describe('durationLabel', () => {
  it('uses weeks and months when they are whole', () => {
    expect(durationLabel(null)).toBe('Ongoing');
    expect(durationLabel(5)).toBe('5 days');
    expect(durationLabel(14)).toBe('2 weeks');
    expect(durationLabel(30)).toBe('1 month');
    expect(durationLabel(90)).toBe('3 months');
  });
});

describe('railSpan', () => {
  const at = (h: number, m = 0) => new Date(2026, 11, 11, h, m).toISOString();
  it('covers whole hours around the visits', () => {
    const span = railSpan([{ starts_at: at(9, 15), ends_at: at(9, 30) }, { starts_at: at(12, 0), ends_at: at(12, 15) }], new Date(2026, 11, 11, 5, 0));
    expect(span).toEqual({ start: 9 * 60, end: 13 * 60 });
  });
  it('is empty without visits', () => {
    expect(railSpan([], new Date())).toBeNull();
  });
});

describe('doctorShortName', () => {
  it('keeps the title and surname', () => {
    expect(doctorShortName('Dr Rohan Mehta')).toBe('Dr Mehta');
    expect(doctorShortName('Meera Iyer')).toBe('Dr Iyer');
  });
});

describe('railSpan and the current time', () => {
  const at = (h: number, m = 0) => new Date(2026, 11, 11, h, m).toISOString();
  it('stretches to show "now" shortly before clinic starts', () => {
    expect(railSpan([{ starts_at: at(9), ends_at: at(9, 30) }], new Date(2026, 11, 11, 8, 10))).toEqual({ start: 8 * 60, end: 10 * 60 });
  });
});
