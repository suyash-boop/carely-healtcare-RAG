import { dayPart, groupByDayPart, hoursAndMinutes, relativeDay, splitDateLabel, to12h } from '../format';

describe('to12h', () => {
  it.each([
    ['09:00', '9:00 am'],
    ['00:30', '12:30 am'],
    ['12:15', '12:15 pm'],
    ['14:30', '2:30 pm'],
    ['23:45', '11:45 pm'],
  ])('%s -> %s', (input, out) => expect(to12h(input)).toBe(out));
});

describe('dayPart and grouping', () => {
  it('splits the day at noon and 5 pm', () => {
    expect(dayPart('11:59')).toBe('Morning');
    expect(dayPart('12:00')).toBe('Afternoon');
    expect(dayPart('17:00')).toBe('Evening');
  });

  it('keeps order and drops empty groups', () => {
    const slots = [{ time_label: '09:00' }, { time_label: '09:30' }, { time_label: '17:30' }];
    expect(groupByDayPart(slots)).toEqual([
      { part: 'Morning', slots: [slots[0], slots[1]] },
      { part: 'Evening', slots: [slots[2]] },
    ]);
  });
});

describe('relativeDay', () => {
  const now = new Date(2026, 11, 10, 22, 0);
  it('names nearby days', () => {
    expect(relativeDay(new Date(2026, 11, 10, 23, 30).toISOString(), now)).toBe('Today');
    expect(relativeDay(new Date(2026, 11, 11, 0, 30).toISOString(), now)).toBe('Tomorrow');
    expect(relativeDay(new Date(2026, 11, 15, 9, 0).toISOString(), now)).toBe('In 5 days');
    expect(relativeDay(new Date(2026, 11, 9, 9, 0).toISOString(), now)).toBe('Yesterday');
    expect(relativeDay(new Date(2026, 11, 7, 9, 0).toISOString(), now)).toBe('3 days ago');
  });
});

it('splits a date label', () => {
  expect(splitDateLabel('Thu 12 Dec')).toEqual({ weekday: 'Thu', day: '12', month: 'Dec' });
});

it('turns minutes into hours and minutes', () => {
  expect(hoursAndMinutes(465)).toEqual({ hours: 7, minutes: 45 });
  expect(hoursAndMinutes(-5)).toEqual({ hours: 0, minutes: 0 });
});
