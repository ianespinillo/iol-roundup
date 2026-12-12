import {
  type CanActivate,
  type ExecutionContext,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { UserRole } from '@iol-roundup/shared';
import { ApiException } from '../common/api-exception.js';
import { UsersService } from '../users/users.service.js';
import { type AuthUser, IS_PUBLIC, REQUIRED_ROLES } from './decorators.js';
import { TokenService } from './token.service.js';

/** Global guard: every route needs a valid token unless marked `@Public()`. */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    private readonly users: UsersService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) {
      return true;
    }
    const request = context
      .switchToHttp()
      .getRequest<{ headers: { authorization?: string }; user?: AuthUser }>();
    const [scheme, token] = (request.headers.authorization ?? '').split(' ');
    const userId =
      scheme === 'Bearer' && token
        ? await this.tokens.verify(token)
        : undefined;
    // Read on every request, so blocking and role changes apply at once.
    const user = userId ? await this.users.findById(userId) : undefined;
    if (!user) {
      throw new ApiException(401, 'UNAUTHENTICATED', 'A valid token is required');
    }
    if (user.status === 'BLOCKED') {
      throw new ApiException(403, 'USER_BLOCKED', 'This account is blocked');
    }
    const roles = this.reflector.getAllAndOverride<UserRole[]>(
      REQUIRED_ROLES,
      targets,
    );
    if (roles && !roles.includes(user.role)) {
      throw new ApiException(403, 'FORBIDDEN', 'You cannot do this');
    }
    request.user = { id: user.id, role: user.role };
    return true;
  }
}
