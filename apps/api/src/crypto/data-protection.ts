import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  randomBytes,
} from 'node:crypto';

const IV_BYTES = 12;
const TAG_BYTES = 16;

/** Encryption at rest and keyed hashes for DNI, PAN and CVV (planning 2). */
export class DataProtection {
  private readonly encryptionKey: Buffer;
  private readonly hmacKey: Buffer;

  constructor(key: Buffer) {
    this.encryptionKey = key;
    // Derived, so the HMAC never reuses the encryption key (assumption A3).
    this.hmacKey = Buffer.from(
      hkdfSync('sha256', key, Buffer.alloc(0), 'iol-roundup:hmac:v1', 32),
    );
  }

  /** AES-256-GCM, laid out as `iv | tag | ciphertext`. */
  encrypt(plain: string): Buffer {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv('aes-256-gcm', this.encryptionKey, iv);
    const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), body]);
  }

  decrypt(payload: Buffer): string {
    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.encryptionKey,
      payload.subarray(0, IV_BYTES),
      { authTagLength: TAG_BYTES },
    );
    decipher.setAuthTag(payload.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
    return Buffer.concat([
      decipher.update(payload.subarray(IV_BYTES + TAG_BYTES)),
      decipher.final(),
    ]).toString('utf8');
  }

  hmac(purpose: string, value: string): string {
    return createHmac('sha256', this.hmacKey)
      .update(`${purpose}:${value}`)
      .digest('hex');
  }

  /** A 7 digit DNI and its zero padded form are the same document. */
  dniHash(dni: string): string {
    return this.hmac('dni', dni.padStart(8, '0'));
  }
}
