import type { RoundingLevel } from './enums.js';

/** Rounding unit in cents (planning 5.1). `NONE` disables rounding. */
export const ROUNDING_UNIT_CENTS: Record<RoundingLevel, bigint> = {
  NONE: 1n,
  PESO: 100n,
  DECENA: 1_000n,
  CENTENA: 10_000n,
  MIL: 100_000n,
};

export function roundUp(amountCents: bigint, unitCents: bigint) {
  const rounded = ((amountCents + unitCents - 1n) / unitCents) * unitCents;
  return { rounded, roundup: rounded - amountCents };
}

export interface Rounding {
  roundedCents: bigint;
  roundupCents: bigint;
  fixedCents: bigint;
  /** `roundup + fixed`: what this purchase wants to invest. */
  requiredCents: bigint;
}

export function computeRounding(
  amountCents: bigint,
  level: RoundingLevel,
  fixedCents: bigint,
): Rounding {
  if (amountCents < 0n || fixedCents < 0n) {
    throw new RangeError('amounts must not be negative');
  }
  const { rounded, roundup } = roundUp(amountCents, ROUNDING_UNIT_CENTS[level]);
  return {
    roundedCents: rounded,
    roundupCents: roundup,
    fixedCents,
    requiredCents: roundup + fixedCents,
  };
}
