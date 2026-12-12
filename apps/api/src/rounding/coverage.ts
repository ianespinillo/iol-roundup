export interface Sources {
  spendable: bigint;
  carryOver: bigint;
  investableFree: bigint;
}

export interface Coverage extends Sources {
  /** `CARRY_OVER` left after coverage; it joins this purchase (assumption A1). */
  carryIn: bigint;
  shortfall: bigint;
}

const min = (a: bigint, b: bigint) => (a < b ? a : b);

/**
 * Covers `required` from SPENDABLE, CARRY_OVER and free INVESTABLE, in that
 * order (planning 5.1). All or nothing: when they are not enough no source is
 * touched and the shortfall is reported.
 */
export function cover(requiredCents: bigint, available: Sources): Coverage {
  const total =
    available.spendable + available.carryOver + available.investableFree;
  if (total < requiredCents) {
    return {
      spendable: 0n,
      carryOver: 0n,
      investableFree: 0n,
      carryIn: 0n,
      shortfall: requiredCents - total,
    };
  }
  const spendable = min(requiredCents, available.spendable);
  const carryOver = min(requiredCents - spendable, available.carryOver);
  return {
    spendable,
    carryOver,
    investableFree: requiredCents - spendable - carryOver,
    carryIn: available.carryOver - carryOver,
    shortfall: 0n,
  };
}
