import { Controller, Get } from '@nestjs/common';
import { portfolioSchema } from '@iol-roundup/shared';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../auth/decorators.js';
import { PortfolioService } from './portfolio.service.js';

@Controller('portfolio')
export class PortfolioController {
  constructor(private readonly portfolio: PortfolioService) {}

  @Get()
  async get(@CurrentUser() user: AuthUser) {
    return z.encode(portfolioSchema, await this.portfolio.get(user.id));
  }
}
