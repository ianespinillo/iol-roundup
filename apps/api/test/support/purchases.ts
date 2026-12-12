import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { App } from 'supertest/types.js';
import { merchants, strategies } from '../../src/db/schema.js';
import { seedMerchants } from '../../src/db/seed.js';
import { withUserLock } from '../../src/db/user-lock.js';
import { LedgerService } from '../../src/wallet/ledger.service.js';
import { bearer, database, http } from './app.js';
import { registerUser } from './fixtures.js';

export interface Shopper {
  token: string;
  userId: string;
  cardId: string;
  cardToken: string;
  merchantId: string;
}

/** A user with a card, rounding to the hundred plus a $500 fixed amount. */
export async function newShopper(
  app: INestApplication<App>,
): Promise<Shopper> {
  const db = database(app);
  await seedMerchants(db);
  const { token, userId } = await registerUser(app);
  const issued = await http(app).post('/cards').set(bearer(token)).expect(201);
  await db
    .update(strategies)
    .set({ roundingLevel: 'CENTENA', fixedAmountCents: 50_000n })
    .where(eq(strategies.userId, userId));
  const [merchant] = await db
    .select()
    .from(merchants)
    .where(eq(merchants.name, "McDonald's"));
  return {
    token,
    userId,
    cardId: issued.body.card.id,
    cardToken: issued.body.card.token,
    merchantId: merchant!.id,
  };
}

/** Puts money straight into wallet accounts, with a balanced journal. */
export async function fund(
  app: INestApplication,
  userId: string,
  amounts: { spendable?: bigint; carryOver?: bigint; investable?: bigint },
): Promise<void> {
  const { spendable = 0n, carryOver = 0n, investable = 0n } = amounts;
  const ledger = app.get(LedgerService);
  await withUserLock(database(app), userId, (tx) =>
    ledger.post(tx, {
      userId,
      refType: 'ADJUSTMENT',
      refId: randomUUID(),
      lines: [
        { account: 'SPENDABLE', amountCents: spendable },
        { account: 'CARRY_OVER', amountCents: carryOver },
        { account: 'INVESTABLE', amountCents: investable },
        {
          account: 'FUNDING',
          amountCents: -(spendable + carryOver + investable),
        },
      ],
    }),
  );
}

export function purchase(
  app: INestApplication<App>,
  shopper: Shopper,
  {
    amountCents = '135040',
    key = randomUUID(),
    merchantId = shopper.merchantId,
    cardToken,
  }: {
    amountCents?: string;
    key?: string;
    merchantId?: string;
    cardToken?: string;
  } = {},
) {
  return http(app)
    .post('/simulator/purchase')
    .set(bearer(shopper.token))
    .set('Idempotency-Key', key)
    .send({ merchantId, amountCents, cardToken });
}

export async function balancesOf(
  app: INestApplication<App>,
  shopper: Shopper,
) {
  const response = await http(app)
    .get('/wallet/balances')
    .set(bearer(shopper.token))
    .expect(200);
  return response.body;
}
