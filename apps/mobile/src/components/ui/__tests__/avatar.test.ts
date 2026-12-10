import { initialsOf, tintFor } from '../avatar';

describe('initialsOf', () => {
  it('uses first and last name', () => {
    expect(initialsOf('Vikram Nair')).toBe('VN');
    expect(initialsOf("Joseph D'Souza")).toBe('JD');
  });

  it('skips titles', () => {
    expect(initialsOf('Dr Sana Qureshi')).toBe('SQ');
    expect(initialsOf('Nurse Priya Nair')).toBe('PN');
  });

  it('handles single names and blanks', () => {
    expect(initialsOf('Asha')).toBe('A');
    expect(initialsOf('   ')).toBe('?');
  });
});

describe('tintFor', () => {
  it('gives the same person the same colour every time', () => {
    expect(tintFor('Vikram Nair')).toBe(tintFor('Vikram Nair'));
  });
});
