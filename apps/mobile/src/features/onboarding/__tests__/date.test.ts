import { formatDateInput, isoToDisplay, parseDob } from '../date';

const TODAY = new Date(2026, 11, 10); // 10 Dec 2026

describe('formatDateInput', () => {
  it('adds slashes as digits are typed', () => {
    expect(formatDateInput('14')).toBe('14');
    expect(formatDateInput('1403')).toBe('14/03');
    expect(formatDateInput('14031972')).toBe('14/03/1972');
  });

  it('ignores anything that is not a digit and caps the length', () => {
    expect(formatDateInput('14-03-1972-99')).toBe('14/03/1972');
  });
});

describe('parseDob', () => {
  it('turns a valid date into ISO', () => {
    expect(parseDob('14/03/1972', TODAY)).toBe('1972-03-14');
    expect(parseDob('29/02/2024', TODAY)).toBe('2024-02-29');
  });

  it('rejects impossible, future and implausibly old dates', () => {
    expect(parseDob('31/02/1990', TODAY)).toBeNull();
    expect(parseDob('29/02/2023', TODAY)).toBeNull();
    expect(parseDob('11/12/2026', TODAY)).toBeNull();
    expect(parseDob('01/01/1890', TODAY)).toBeNull();
    expect(parseDob('1/3/1972', TODAY)).toBeNull();
  });

  it('accepts today', () => {
    expect(parseDob('10/12/2026', TODAY)).toBe('2026-12-10');
  });
});

describe('isoToDisplay', () => {
  it('round-trips with parseDob', () => {
    expect(isoToDisplay('1972-03-14')).toBe('14/03/1972');
    expect(isoToDisplay(null)).toBe('');
  });
});
