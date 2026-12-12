import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { centsSchema, positiveCentsSchema, signedCentsSchema } from './money.js';

describe('money over JSON', () => {
  it('decodes a decimal integer string to bigint and encodes it back', () => {
    expect(centsSchema.parse('135040')).toBe(135_040n);
    expect(z.encode(centsSchema, 135_040n)).toBe('135040');
  });

  it.each([135040, '1350.40', '-1', '01', '', ' 1', '1e3', '9'.repeat(19)])(
    'rejects %j',
    (value) => {
      expect(centsSchema.safeParse(value).success).toBe(false);
    },
  );

  it('rejects zero where a positive amount is required', () => {
    expect(positiveCentsSchema.safeParse('0').success).toBe(false);
  });

  it('allows negatives only in the signed schema', () => {
    expect(signedCentsSchema.parse('-500')).toBe(-500n);
  });
});
