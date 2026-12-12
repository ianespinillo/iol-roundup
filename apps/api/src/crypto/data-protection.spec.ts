import { DataProtection } from './data-protection.js';

const protection = new DataProtection(Buffer.alloc(32, 1));

describe('DataProtection', () => {
  it('encrypts with a fresh IV and decrypts back', () => {
    const first = protection.encrypt('30123456');
    const second = protection.encrypt('30123456');
    expect(first.equals(second)).toBe(false);
    expect(first.includes('30123456')).toBe(false);
    expect(protection.decrypt(first)).toBe('30123456');
  });

  it('detects tampering', () => {
    const payload = protection.encrypt('30123456');
    payload[payload.length - 1] = payload[payload.length - 1]! ^ 1;
    expect(() => protection.decrypt(payload)).toThrow();
  });

  it('hashes a DNI with a key, ignoring a leading zero', () => {
    const other = new DataProtection(Buffer.alloc(32, 2));
    expect(protection.dniHash('1234567')).toBe(protection.dniHash('01234567'));
    expect(protection.dniHash('1234567')).not.toBe(other.dniHash('1234567'));
    expect(protection.dniHash('1234567')).not.toContain('1234567');
  });
});
