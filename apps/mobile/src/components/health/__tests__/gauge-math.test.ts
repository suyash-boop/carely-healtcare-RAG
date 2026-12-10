import { gaugeFillLength, semicircleLength } from '../gauge-math';

describe('gauge maths', () => {
  const r = 118;
  const full = semicircleLength(r);

  it('fills in proportion to value / max', () => {
    expect(gaugeFillLength(12, 14, r)).toBeCloseTo((12 / 14) * full);
    expect(gaugeFillLength(7, 14, r)).toBeCloseTo(full / 2);
  });

  it('never goes past the ends of the arc', () => {
    expect(gaugeFillLength(20, 14, r)).toBeCloseTo(full);
    expect(gaugeFillLength(-3, 14, r)).toBe(0);
  });

  it('draws nothing for a missing or zero maximum', () => {
    expect(gaugeFillLength(5, 0, r)).toBe(0);
    expect(gaugeFillLength(Number.NaN, 14, r)).toBe(0);
  });
});
