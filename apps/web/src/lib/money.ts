/** Pure money helpers. Cents are `bigint` everywhere; no floating point. */

const GROUPED = /^\d{1,3}(\.\d{3})+$/;

/** `135040n` -> `$ 1.350,40`. */
export function formatCents(cents: bigint): string {
  const sign = cents < 0n ? '-' : '';
  const abs = cents < 0n ? -cents : cents;
  const whole = (abs / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const fraction = (abs % 100n).toString().padStart(2, '0');
  return `${sign}$ ${whole},${fraction}`;
}

/** `1000000n` -> `US$ 10.000,00`. */
export function formatUsdCents(cents: bigint): string {
  return formatCents(cents).replace('$', 'US$');
}

/** Plain text for an input field: `135040n` -> `1350,40`. */
export function centsToInput(cents: bigint): string {
  const fraction = cents % 100n;
  const whole = (cents / 100n).toString();
  return fraction === 0n ? whole : `${whole},${fraction.toString().padStart(2, '0')}`;
}

/**
 * Parses a non-negative amount of pesos as typed in es-AR (`1.350,40`,
 * `1350,4`, `1350.40`). Returns cents, or `null` when the text is not valid.
 */
export function parsePesos(text: string): bigint | null {
  const value = text.replace(/[\s$]/g, '');
  let whole: string;
  let fraction = '';
  if (value.includes(',')) {
    const parts = value.split(',');
    if (parts.length !== 2) return null;
    [whole, fraction] = parts as [string, string];
    if (GROUPED.test(whole)) whole = whole.replaceAll('.', '');
  } else if (GROUPED.test(value)) {
    whole = value.replaceAll('.', '');
  } else {
    const parts = value.split('.');
    if (parts.length > 2) return null;
    whole = parts[0]!;
    fraction = parts[1] ?? '';
  }
  if (!/^\d{1,15}$/.test(whole) || !/^\d{0,2}$/.test(fraction)) return null;
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
}
