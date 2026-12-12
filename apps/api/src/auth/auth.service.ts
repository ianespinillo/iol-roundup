import { Injectable } from '@nestjs/common';
import { hash, verify } from '@node-rs/argon2';
import type {
  AuthResponse,
  loginRequestSchema,
  registerRequestSchema,
} from '@iol-roundup/shared';
import type { z } from 'zod';
import { ApiException } from '../common/api-exception.js';
import { UsersService } from '../users/users.service.js';
import { TokenService } from './token.service.js';

@Injectable()
export class AuthService {
  /** Compared against when the email is unknown, so timing gives nothing away. */
  private readonly decoyHash = hash('decoy password');

  constructor(
    private readonly users: UsersService,
    private readonly tokens: TokenService,
  ) {}

  async register(
    data: z.output<typeof registerRequestSchema>,
  ): Promise<AuthResponse> {
    // @node-rs/argon2 defaults to argon2id.
    const user = await this.users.create(data, await hash(data.password));
    return {
      token: await this.tokens.sign(user.id),
      user: this.users.profile(user),
    };
  }

  async login(
    data: z.output<typeof loginRequestSchema>,
  ): Promise<AuthResponse> {
    const user = await this.users.findByEmail(data.email);
    const matches = await verify(
      user?.passwordHash ?? (await this.decoyHash),
      data.password,
    );
    if (!user || !matches) {
      throw new ApiException(
        401,
        'INVALID_CREDENTIALS',
        'Wrong email or password',
      );
    }
    if (user.status === 'BLOCKED') {
      throw new ApiException(403, 'USER_BLOCKED', 'This account is blocked');
    }
    return {
      token: await this.tokens.sign(user.id),
      user: this.users.profile(user),
    };
  }
}
