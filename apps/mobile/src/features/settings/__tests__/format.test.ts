import { ageFrom, dayRanges, fromMinutes, hoursSummary, toMinutes, usd } from '../format';

describe('ageFrom', () => {
  const today = new Date(2026, 11, 11); // 11 Dec 2026
  it('counts whole years', () => {
    expect(ageFrom('1990-06-15', today)).toBe(36);
    expect(ageFrom('1990-12-11', today)).toBe(36);
    expect(ageFrom('1990-12-12', today)).toBe(35);
  });
  it('gives null for missing or broken dates', () => {
    expect(ageFrom(null, today)).toBeNull();
    expect(ageFrom('not a date', today)).toBeNull();
  });
});

describe('dayRanges', () => {
  it.each([
    [[0, 1, 2, 3, 4], 'Mon–Fri'],
    [[0, 2, 4], 'Mon, Wed, Fri'],
    [[4, 0, 1, 2], 'Mon–Wed, Fri'],
    [[5, 6], 'Sat, Sun'],
    [[], ''],
  ])('%j -> %s', (days, out) => expect(dayRanges(days)).toBe(out));
});

describe('hoursSummary', () => {
  it('groups days with the same hours, in week order', () => {
    const hours = [
      { weekday: 5, start: '10:00', end: '13:00' },
      ...[0, 1, 2, 3, 4].map((weekday) => ({ weekday, start: '09:00', end: '17:00' })),
    ];
    expect(hoursSummary(hours)).toEqual(['Mon–Fri 9:00 am–5:00 pm', 'Sat 10:00 am–1:00 pm']);
  });
});

describe('minutes', () => {
  it('round-trips HH:MM', () => {
    expect(toMinutes('09:30')).toBe(570);
    expect(fromMinutes(570)).toBe('09:30');
    expect(fromMinutes(24 * 60)).toBe('23:59');
  });
});

it('formats dollars', () => expect(usd(0.4)).toBe('$0.40'));
