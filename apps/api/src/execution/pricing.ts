import type { InstrumentType } from '@iol-roundup/shared';

/** Room above the ask for the limit price (planning 5.3). */
const BUFFER_BPS = 50n;
/** Estimated commission; the real one is still unconfirmed (planning 0). */
const FEE_BPS = 50n;
const BPS = 10_000n;
/** `orders.quantity` is a 32 bit integer. */
const MAX_QUANTITY = 2_147_483_647n;

const ceilDiv = (a: bigint, b: bigint) => (a + b - 1n) / b;

/** Funds are subscribed by amount at their unit value: no buffer, no fee. */
export function limitPrice(askCents: bigint, type: InstrumentType): bigint {
  return type === 'FCI' ? askCents : ceilDiv(askCents * (BPS + BUFFER_BPS), BPS);
}

export function estimatedFee(notionalCents: bigint, type: InstrumentType): bigint {
  return type === 'FCI' ? 0n : ceilDiv(notionalCents * FEE_BPS, BPS);
}

/** Whole units that `amountCents` pays for, at the worst accepted price. */
export function planOrder(
  amountCents: bigint,
  askCents: bigint,
  type: InstrumentType,
) {
  const limit = limitPrice(askCents, type);
  const perUnit = limit + estimatedFee(limit, type);
  const units = amountCents / perUnit;
  const quantity = units > MAX_QUANTITY ? MAX_QUANTITY : units;
  return {
    quantity: Number(quantity),
    limitPriceCents: limit,
    feesCents: estimatedFee(quantity * limit, type),
  };
}
