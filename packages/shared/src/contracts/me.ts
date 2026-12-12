import { z } from 'zod';
import { userProfileSchema } from './auth.js';
import { strategySchema } from './strategy.js';
import { walletBalancesSchema } from './wallet.js';

/** `GET /me` */
export const meSchema = z.object({
  user: userProfileSchema,
  balances: walletBalancesSchema,
  strategy: strategySchema,
});
export type Me = z.output<typeof meSchema>;
