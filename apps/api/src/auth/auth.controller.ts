import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import {
  authResponseSchema,
  loginRequestSchema,
  registerRequestSchema,
} from '@iol-roundup/shared';
import { z } from 'zod';
import { ZodPipe } from '../common/zod.pipe.js';
import { AuthService } from './auth.service.js';
import { Public } from './decorators.js';

@Public()
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  async register(
    @Body(new ZodPipe(registerRequestSchema))
    body: z.output<typeof registerRequestSchema>,
  ) {
    return z.encode(authResponseSchema, await this.auth.register(body));
  }

  @Post('login')
  @HttpCode(200)
  async login(
    @Body(new ZodPipe(loginRequestSchema))
    body: z.output<typeof loginRequestSchema>,
  ) {
    return z.encode(authResponseSchema, await this.auth.login(body));
  }
}
