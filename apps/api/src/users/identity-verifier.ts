export const IDENTITY_VERIFIER = Symbol('IDENTITY_VERIFIER');

export interface IdentityData {
  dni: string;
  firstName: string;
  lastName: string;
  birthDate: string;
}

export interface IdentityVerifier {
  verify(data: IdentityData): Promise<boolean>;
}

/**
 * Stand-in for a RENAPER lookup, which is outside the MVP (planning 5.6).
 * The DNI format is already validated, so it accepts everyone.
 */
export class MockIdentityVerifier implements IdentityVerifier {
  async verify(_data: IdentityData): Promise<boolean> {
    return true;
  }
}
