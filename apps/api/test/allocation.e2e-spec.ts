import type { INestApplication } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { investmentIntents, merchants, strategies } from '../src/db/schema.js';
import { bearer, createTestApp, database, http, resetDatabase } from './support/app.js';
import { balancesOf, fund, newShopper, purchase, type Shopper } from './support/purchases.js';
import { routeBody } from './support/routes.js';

describe('allocation (planning 5.2)', () => {
  let app: INestApplication;
  let shopper: Shopper;
  let kiosk: string;

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await resetDatabase(app);
    shopper = await newShopper(app);
    await fund(app, shopper.userId, { spendable: 1_000_000n });
    const [row] = await database(app)
      .select()
      .from(merchants)
      .where(eq(merchants.name, 'Kiosco La Esquina'));
    kiosk = row!.id;
  });

  const activateRoute = async () => {
    const { body } = await http(app)
      .post('/routes')
      .set(bearer(shopper.token))
      .send(routeBody())
      .expect(201);
    await http(app)
      .post(`/routes/${body.id}/activate`)
      .set(bearer(shopper.token))
      .expect(200);
    return body.id as string;
  };

  it('leaves the purchase ALLOCATED with intents adding up to investable', async () => {
    await activateRoute();

    const { body } = await purchase(app, shopper, { merchantId: kiosk }).expect(201);

    expect(body.status).toBe('ALLOCATED');
    expect(body.investableCents).toBe('54960');
    expect(body.intents).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ symbol: 'SPY', amountCents: '32976', reason: 'ROUTE_NODE', routeNodeId: 'n1', status: 'PENDING' }),
        expect.objectContaining({ symbol: 'AAPL', amountCents: '21984', routeNodeId: 'n2' }),
      ]),
    );
    expect(body.intents).toHaveLength(2);
    expect(await balancesOf(app, shopper)).toMatchObject({
      investableCents: '54960',
      investableFreeCents: '0',
    });
  });

  it('sends a listed merchant to its instrument and others to the default ETF', async () => {
    const listed = await purchase(app, shopper).expect(201);
    const unlisted = await purchase(app, shopper, { merchantId: kiosk }).expect(201);

    expect(listed.body.intents).toMatchObject([{ symbol: 'MCD', reason: 'MERCHANT', amountCents: '54960' }]);
    expect(unlisted.body.intents).toMatchObject([{ symbol: 'SPY', reason: 'DEFAULT_ETF' }]);
  });

  it('does not move the intents when the route changes later', async () => {
    const id = await activateRoute();
    const { body } = await purchase(app, shopper, { merchantId: kiosk }).expect(201);

    await http(app)
      .put(`/routes/${id}`)
      .set(bearer(shopper.token))
      .send({ ...routeBody([['KO', 100]]), version: 1 })
      .expect(200);

    const read = await http(app)
      .get(`/transactions/${body.id}`)
      .set(bearer(shopper.token))
      .expect(200);
    expect(read.body.intents).toEqual(body.intents);
    expect(read.body.strategySnapshot.route.version).toBe(1);
  });

  describe('POST /strategy/preview', () => {
    const preview = (body: object) =>
      http(app).post('/strategy/preview').set(bearer(shopper.token)).send(body);

    it('simulates rounding and destinations without moving anything', async () => {
      await fund(app, shopper.userId, { carryOver: 32_000n });
      const before = await balancesOf(app, shopper);

      const { body } = await preview({
        amountCents: '135040',
        merchantId: shopper.merchantId,
      }).expect(200);

      expect(body).toEqual({
        amountCents: '135040',
        roundedCents: '140000',
        roundupCents: '4960',
        fixedCents: '50000',
        requiredCents: '54960',
        carryInCents: '32000',
        investableCents: '86960',
        destinations: [
          { symbol: 'MCD', market: 'bCBA', amountCents: '86960', reason: 'MERCHANT', routeNodeId: null },
        ],
      });
      expect(await balancesOf(app, shopper)).toEqual(before);
      expect(await database(app).select().from(investmentIntents)).toEqual([]);
    });

    it('works with an empty wallet and shows nothing when nothing is added', async () => {
      await database(app)
        .update(strategies)
        .set({ roundingLevel: 'NONE', fixedAmountCents: 0n })
        .where(eq(strategies.userId, shopper.userId));

      const { body } = await preview({ amountCents: '99999999', merchantId: kiosk }).expect(200);

      expect(body).toMatchObject({ investableCents: '0', destinations: [] });
    });

    it('rejects an unknown merchant', async () => {
      await preview({
        amountCents: '1',
        merchantId: '00000000-0000-4000-8000-000000000000',
      }).expect(404);
    });
  });
});
