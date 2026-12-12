import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import type { registerRequestSchema, UserProfile } from '@iol-roundup/shared';
import { eq } from 'drizzle-orm';
import type { z } from 'zod';
import { ApiException } from '../common/api-exception.js';
import { DataProtection } from '../crypto/data-protection.js';
import { DB, type Db, isUniqueViolation } from '../db/db.js';
import { users } from '../db/schema.js';
import { StrategiesService } from '../strategies/strategies.service.js';
import { WalletService } from '../wallet/wallet.service.js';
import {
  IDENTITY_VERIFIER,
  type IdentityVerifier,
} from './identity-verifier.js';

type Registration = z.output<typeof registerRequestSchema>;
export type UserRow = typeof users.$inferSelect;

@Injectable()
export class UsersService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(IDENTITY_VERIFIER) private readonly identity: IdentityVerifier,
    private readonly protection: DataProtection,
    private readonly wallet: WalletService,
    private readonly strategies: StrategiesService,
  ) {}

  /** Creates the user with their wallet accounts and default strategy. */
  async create(data: Registration, passwordHash: string): Promise<UserRow> {
    if (!(await this.identity.verify(data))) {
      throw new ApiException(
        422,
        'IDENTITY_NOT_VERIFIED',
        'The identity could not be verified',
      );
    }
    const id = randomUUID();
    try {
      return await this.db.transaction(async (tx) => {
        const [user] = await tx
          .insert(users)
          .values({
            id,
            dniHash: this.protection.dniHash(data.dni),
            dniEncrypted: this.protection.encrypt(data.dni),
            firstName: data.firstName,
            lastName: data.lastName,
            birthDate: data.birthDate,
            email: data.email,
            passwordHash,
            status: 'ACTIVE',
          })
          .returning();
        await this.wallet.createAccounts(tx, id);
        await this.strategies.createDefault(tx, id);
        return user!;
      });
    } catch (error) {
      if (isUniqueViolation(error, 'users_dni_hash_unique')) {
        throw new ApiException(
          409,
          'DNI_ALREADY_REGISTERED',
          'That DNI already has an account',
        );
      }
      if (isUniqueViolation(error, 'users_email_unique')) {
        throw new ApiException(
          409,
          'EMAIL_ALREADY_REGISTERED',
          'That email already has an account',
        );
      }
      throw error;
    }
  }

  async findByEmail(email: string): Promise<UserRow | undefined> {
    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(users.email, email));
    return user;
  }

  async findById(id: string): Promise<UserRow | undefined> {
    const [user] = await this.db.select().from(users).where(eq(users.id, id));
    return user;
  }

  profile(user: UserRow): UserProfile {
    const dni = this.protection.decrypt(user.dniEncrypted);
    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      birthDate: user.birthDate,
      dniMasked: `${'*'.repeat(dni.length - 3)}${dni.slice(-3)}`,
      status: user.status,
      role: user.role,
      createdAt: user.createdAt.toISOString(),
    };
  }
}
