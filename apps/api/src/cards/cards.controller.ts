import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import {
  cardSchema,
  cardStatusRequestSchema,
  idSchema,
  issuedCardSchema,
} from '@iol-roundup/shared';
import { z } from 'zod';
import { type AuthUser, CurrentUser } from '../auth/decorators.js';
import { ZodPipe } from '../common/zod.pipe.js';
import { CardsService } from './cards.service.js';

@Controller('cards')
export class CardsController {
  constructor(private readonly cards: CardsService) {}

  @Post()
  async issue(@CurrentUser() user: AuthUser) {
    return z.encode(issuedCardSchema, await this.cards.issue(user.id));
  }

  @Get('me')
  async me(@CurrentUser() user: AuthUser) {
    return z.encode(cardSchema, await this.cards.current(user.id));
  }

  @Patch(':id/status')
  async setStatus(
    @CurrentUser() user: AuthUser,
    @Param('id', new ZodPipe(idSchema)) id: string,
    @Body(new ZodPipe(cardStatusRequestSchema))
    body: z.output<typeof cardStatusRequestSchema>,
  ) {
    return z.encode(
      cardSchema,
      await this.cards.setStatus(user.id, id, body.status),
    );
  }
}
