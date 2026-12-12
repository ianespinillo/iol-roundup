import { generatePan, isLuhnValid, TEST_BIN } from './pan.js';

describe('card numbers (planning 5.5)', () => {
  it('uses a BIN outside every real network range', () => {
    // Real networks start with 2 to 6; 1 is used by airlines.
    expect(TEST_BIN).toMatch(/^9\d{5}$/);
  });

  it('generates 16 digits with a valid Luhn check digit', () => {
    for (let i = 0; i < 100; i += 1) {
      const pan = generatePan();
      expect(pan).toMatch(/^\d{16}$/);
      expect(pan.startsWith(TEST_BIN)).toBe(true);
      expect(isLuhnValid(pan)).toBe(true);
    }
  });

  it('recognises an invalid check digit', () => {
    expect(isLuhnValid('4111111111111111')).toBe(true);
    expect(isLuhnValid('4111111111111112')).toBe(false);
  });
});
