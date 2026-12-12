import { describe, expect, it } from 'vitest';
import { computeRounding, roundUp } from './rounding.js';

describe('computeRounding (planning 5.1, $1.350,40)', () => {
  it.each([
    ['PESO', 135_100n, 60n],
    ['DECENA', 136_000n, 960n],
    ['CENTENA', 140_000n, 4_960n],
    ['MIL', 200_000n, 64_960n],
  ] as const)('%s', (level, roundedCents, roundupCents) => {
    expect(computeRounding(135_040n, level, 0n)).toEqual({
      roundedCents,
      roundupCents,
      fixedCents: 0n,
      requiredCents: roundupCents,
    });
  });

  it.each(['PESO', 'DECENA', 'CENTENA', 'MIL'] as const)(
    'does not round an exact multiple (%s)',
    (level) => {
      expect(computeRounding(300_000n, level, 0n).roundupCents).toBe(0n);
    },
  );

  it('rounds an amount of zero to zero', () => {
    expect(computeRounding(0n, 'MIL', 0n).roundedCents).toBe(0n);
  });

  it('stays exact beyond Number.MAX_SAFE_INTEGER', () => {
    expect(computeRounding(900_719_925_474_099_301n, 'MIL', 0n)).toMatchObject({
      roundedCents: 900_719_925_474_100_000n,
      roundupCents: 699n,
    });
  });

  it('does not round with NONE but still adds the fixed amount', () => {
    expect(computeRounding(135_040n, 'NONE', 50_000n)).toEqual({
      roundedCents: 135_040n,
      roundupCents: 0n,
      fixedCents: 50_000n,
      requiredCents: 50_000n,
    });
  });

  it('requires roundup plus fixed amount', () => {
    expect(computeRounding(135_040n, 'CENTENA', 50_000n).requiredCents).toBe(
      54_960n,
    );
  });

  it('rejects negative amounts', () => {
    expect(() => computeRounding(-1n, 'PESO', 0n)).toThrow(RangeError);
    expect(() => computeRounding(1n, 'PESO', -1n)).toThrow(RangeError);
  });

  it('exposes the planning roundUp helper', () => {
    expect(roundUp(135_040n, 100n)).toEqual({ rounded: 135_100n, roundup: 60n });
  });
});
