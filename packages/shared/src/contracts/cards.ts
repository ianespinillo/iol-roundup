import { z } from 'zod';
import { CARD_STATUSES } from '../enums.js';
import { centsSchema } from '../money.js';
import { idSchema } from './common.js';

/** `GET /cards/me` and `PATCH /cards/:id/status` */
export const cardSchema = z.object({
  id: idSchema,
  /** Identifier the simulated POS uses. It is not the PAN. */
  token: z.string(),
  bin: z.string().length(6),
  last4: z.string().length(4),
  maskedPan: z.string(),
  expiryMonth: z.number().int().min(1).max(12),
  expiryYear: z.number().int(),
  status: z.enum(CARD_STATUSES),
  dailyLimitCents: centsSchema,
});
export type Card = z.output<typeof cardSchema>;

/** `POST /cards`. The only response that ever carries the PAN and CVV. */
export const issuedCardSchema = z.object({
  card: cardSchema,
  pan: z.string().regex(/^\d{16}$/),
  cvv: z.string().regex(/^\d{3}$/),
});
export type IssuedCard = z.output<typeof issuedCardSchema>;

export const cardStatusRequestSchema = z.object({
  status: z.enum(['ACTIVE', 'FROZEN']),
});
export type CardStatusRequest = z.input<typeof cardStatusRequestSchema>;
