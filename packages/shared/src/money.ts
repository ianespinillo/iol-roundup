import { z } from 'zod';

/**
 * Money is always an integer amount of cents: `bigint` in code, a decimal
 * integer string in JSON. Use `schema.parse(json)` to decode and
 * `z.encode(schema, value)` to build a JSON payload.
 */
function moneyCodec(pattern: RegExp, min: bigint) {
  return z.codec(
    z.string().max(19).regex(pattern, 'must be an integer amount of cents'),
    z.bigint().min(min),
    {
      decode: (value) => BigInt(value),
      encode: (value) => value.toString(),
    },
  );
}

/** Up to 18 digits, so it always fits a PostgreSQL BIGINT. */
const UNSIGNED = /^(0|[1-9]\d{0,17})$/;
const SIGNED = /^(0|-?[1-9]\d{0,17})$/;

export const centsSchema = moneyCodec(UNSIGNED, 0n);
export const positiveCentsSchema = moneyCodec(UNSIGNED, 1n);
export const signedCentsSchema = moneyCodec(SIGNED, -999_999_999_999_999_999n);

export type Cents = bigint;
