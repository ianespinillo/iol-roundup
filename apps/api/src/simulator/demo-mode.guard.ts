import { type CanActivate, Inject, Injectable } from '@nestjs/common';
import { ApiException } from '../common/api-exception.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';

/** The simulator exists in demo mode or while the demo card is enabled. */
@Injectable()
export class DemoModeGuard implements CanActivate {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  canActivate(): boolean {
    if (this.config.demoMode || this.config.cardUnlimited) return true;
    throw new ApiException(404, 'NOT_FOUND', 'Not found');
  }
}
