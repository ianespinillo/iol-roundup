import { randomInt } from 'node:crypto';

/**
 * Own test BIN (planning 5.5). Major industry identifier 9 is left to national
 * bodies and no card network issues it, so it cannot pass for a real card.
 */
export const TEST_BIN = '990000';

function luhnSum(digits: string): number {
  let sum = 0;
  for (let i = 0; i < digits.length; i += 1) {
    let digit = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum;
}

export function isLuhnValid(digits: string): boolean {
  return /^\d+$/.test(digits) && luhnSum(digits) % 10 === 0;
}

export function generatePan(): string {
  const account = String(randomInt(1_000_000_000)).padStart(9, '0');
  const body = `${TEST_BIN}${account}`;
  const check = (10 - (luhnSum(`${body}0`) % 10)) % 10;
  return `${body}${check}`;
}
