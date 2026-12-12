import type { INestApplication } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { App } from 'supertest/types.js';
import { merchants, orders, positions, strategies } from '../../src/db/schema.js';
import { FixtureQuoteProvider } from '../../src/market/fixture-quote.provider.js';
import { QUOTE_PROVIDER } from '../../src/market/quote-provider.js';
import { bearer, database, http } from './app.js';
import { fund, newShopper, type Shopper } from './purchases.js';
import { routeBody } from './routes.js';

export const quotes = (app: INestApplication) =>
  app.get<FixtureQuoteProvider>(QUOTE_PROVIDER);

/** A shopper with plenty of money; every purchase invests $549,60. */
export async function richShopper(app: INestApplication<App>): Promise<Shopper> {
  const shopper = await newShopper(app);
  await fund(app, shopper.userId, { spendable: 100_000_000n });
  return shopper;
}

export async function merchantId(app: INestApplication, name: string) {
  const [row] = await database(app)
    .select()
    .from(merchants)
    .where(eq(merchants.name, name));
  return row!.id;
}

export const target = (symbol: string) => ({
  mode: 'TARGET' as const,
  symbol,
  market: 'bCBA',
});

export async function setFallback(app: INestApplication, userId: string, symbol: string) {
  await database(app)
    .update(strategies)
    .set({ fallbackResidual: target(symbol) })
    .where(eq(strategies.userId, userId));
}

export async function activeRoute(
  app: INestApplication<App>,
  shopper: Shopper,
  body: ReturnType<typeof routeBody> = routeBody(),
): Promise<string> {
  const created = await http(app)
    .post('/routes')
    .set(bearer(shopper.token))
    .send(body)
    .expect(201);
  await http(app)
    .post(`/routes/${created.body.id}/activate`)
    .set(bearer(shopper.token))
    .expect(200);
  return created.body.id;
}

export async function transaction(
  app: INestApplication<App>,
  shopper: Shopper,
  id: string,
) {
  const response = await http(app)
    .get(`/transactions/${id}`)
    .set(bearer(shopper.token))
    .expect(200);
  return response.body;
}

export async function earmarksOf(app: INestApplication<App>, shopper: Shopper) {
  const response = await http(app)
    .get('/earmarks')
    .set(bearer(shopper.token))
    .expect(200);
  return response.body.items as {
    id: string;
    symbol: string;
    amountCents: string;
    sourceRouteId: string | null;
  }[];
}

export const allOrders = (app: INestApplication) =>
  database(app).select().from(orders);

export const holdings = async (app: INestApplication) =>
  Object.fromEntries(
    (await database(app).select().from(positions)).map((row) => [
      row.symbol,
      row.quantity,
    ]),
  );
