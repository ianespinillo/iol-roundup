import type { INestApplication } from '@nestjs/common';
import { bearer, byValue, createTestApp, http, queue, resetDatabase } from './support/app.js';
import {
  activeRoute,
  allOrders,
  earmarksOf,
  holdings,
  merchantId,
  quotes,
  richShopper,
  setFallback,
  target,
  transaction,
} from './support/execution.js';
import { registerUser } from './support/fixtures.js';
import { journalSums } from './support/ledger.js';
import { balancesOf, fund, newShopper, purchase, type Shopper } from './support/purchases.js';
import { routeBody } from './support/routes.js';

describe('leftover policies and earmarks (planning 5.4)', () => {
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
    queue(app).reset();
    quotes(app).resetPrices();
    shopper = await richShopper(app);
    kiosk = await merchantId(app, 'Kiosco La Esquina');
  });
  afterEach(async () => {
    for (const sum of await journalSums(app)) expect(sum).toBe(0n);
  });

  const buy = async (options: Parameters<typeof purchase>[2] = {}) => {
    const { body } = await purchase(app, shopper, options).expect(201);
    await queue(app).drain();
    return transaction(app, shopper, body.id);
  };
  const balances = () => balancesOf(app, shopper);

  it('NEXT_TRANSACTION: the next purchase invests the carried leftover', async () => {
    // $15.000 per unit: nothing fits.
    const first = await buy();

    expect(first).toMatchObject({ status: 'SETTLED', orders: [] });
    expect(first.intents).toMatchObject([{ status: 'RESIDUAL', residualCents: '54960' }]);
    expect((await balances()).carryOverCents).toBe('54960');

    const second = await buy({ merchantId: kiosk });

    expect(second).toMatchObject({ carryInCents: '54960', investableCents: '109920' });
    expect((await balances()).carryOverCents).toBe('109920');
  });

  it('TARGET: earmarks until one unit fits, then orders it', async () => {
    await setFallback(app, shopper.userId, 'SPY');
    quotes(app).setPrice('SPY', 100_000n);

    await buy();
    expect(await earmarksOf(app, shopper)).toMatchObject([{ symbol: 'SPY', amountCents: '54960' }]);
    expect(await balances()).toMatchObject({ earmarkedCents: '54960', investableCents: '0' });

    const second = await buy();

    expect(second.status).toBe('SETTLED');
    expect(second.intents).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ reason: 'EARMARK', symbol: 'SPY', amountCents: '109920', status: 'DONE' }),
      ]),
    );
    expect(await holdings(app)).toEqual({ SPY: 1 });
    expect(await earmarksOf(app, shopper)).toMatchObject([{ amountCents: '9420' }]);
    expect(await balances()).toMatchObject({ earmarkedCents: '9420', reservedCents: '0' });
  });

  it('adds the earmark to an intent for the same symbol', async () => {
    await setFallback(app, shopper.userId, 'SPY');
    quotes(app).setPrice('SPY', 100_000n);
    await buy({ merchantId: kiosk });

    const second = await buy({ merchantId: kiosk });

    expect(second.intents).toMatchObject([{ symbol: 'SPY', reason: 'DEFAULT_ETF', amountCents: '54960', status: 'DONE' }]);
    expect(second.orders).toMatchObject([{ quantity: 1, earmarkCents: '54960' }]);
    expect(await earmarksOf(app, shopper)).toMatchObject([{ amountCents: '9420' }]);
  });

  it('follows the leaf policy, then the route, as frozen at purchase', async () => {
    const body = routeBody([['SPY', 60], ['AAPL', 40]], { residual: target('KO') });
    Object.assign(body.graph.nodes[1]!, { residual: { mode: 'NEXT_TRANSACTION' } });
    const routeId = await activeRoute(app, shopper, body);
    const { body: bought } = await purchase(app, shopper, { merchantId: kiosk }).expect(201);

    // Changing the route afterwards must not touch this purchase.
    await http(app)
      .put(`/routes/${routeId}`)
      .set(bearer(shopper.token))
      .send({ ...routeBody([['MELI', 100]], { residual: target('GGAL') }), version: 1 })
      .expect(200);
    await queue(app).drain();

    expect((await balances()).carryOverCents).toBe('32976');
    expect(await earmarksOf(app, shopper)).toMatchObject([
      { symbol: 'KO', amountCents: '21984', sourceRouteId: routeId },
    ]);
    expect((await transaction(app, shopper, bought.id)).status).toBe('SETTLED');
  });

  it('keeps the earmarks of a deleted route usable', async () => {
    const routeId = await activeRoute(app, shopper, routeBody(undefined, { residual: target('KO') }));
    await purchase(app, shopper, { merchantId: kiosk }).expect(201);
    await http(app).delete(`/routes/${routeId}`).set(bearer(shopper.token)).expect(204);
    await queue(app).drain();

    expect(await earmarksOf(app, shopper)).toMatchObject([
      { symbol: 'KO', amountCents: '54960', sourceRouteId: null },
    ]);
  });

  it('TARGET with a fund subscribes by amount at once', async () => {
    await setFallback(app, shopper.userId, 'IOLPESOS');

    const detail = await buy();

    expect(detail.status).toBe('SETTLED');
    expect(await holdings(app)).toEqual({ IOLPESOS: 549 });
    expect(await allOrders(app)).toHaveLength(1);
    // Less than one unit is left, and stays reserved for the fund.
    expect(await earmarksOf(app, shopper)).toMatchObject([{ symbol: 'IOLPESOS', amountCents: '60' }]);
  });

  it('looks at the earmarks even when a purchase invests nothing', async () => {
    await setFallback(app, shopper.userId, 'SPY');
    await buy();
    const other = await newShopper(app);
    // Enough for one covered purchase and then for one expense only.
    await fund(app, other.userId, { spendable: 325_040n });
    await setFallback(app, other.userId, 'SPY');
    await purchase(app, other).expect(201);
    await queue(app).drain();

    quotes(app).setPrice('SPY', 10_000n);
    // Just enough for the expense, so the investment is cancelled.
    const { body } = await purchase(app, other).expect(201);
    expect(body.status).toBe('INVESTMENT_CANCELLED');
    await queue(app).drain();

    const detail = await transaction(app, other, body.id);
    expect(detail.status).toBe('INVESTMENT_CANCELLED');
    expect(detail.intents).toMatchObject([{ reason: 'EARMARK', symbol: 'SPY', status: 'DONE' }]);
    expect((await holdings(app)).SPY).toBe(5);
  });

  describe('release', () => {
    let id: string;
    beforeEach(async () => {
      await setFallback(app, shopper.userId, 'SPY');
      await buy();
      id = (await earmarksOf(app, shopper))[0]!.id;
    });

    const release = (token = shopper.token) =>
      http(app).post(`/earmarks/${id}/release`).set(bearer(token));

    it('returns the money to free INVESTABLE', async () => {
      const { body } = await release().expect(200);

      expect(body.balances).toMatchObject({
        earmarkedCents: '0',
        investableCents: '54960',
        investableFreeCents: '54960',
      });
      expect(await earmarksOf(app, shopper)).toEqual([]);
    });

    it('releases once when asked twice at the same time', async () => {
      const responses = await Promise.all([release(), release()]);

      expect(responses.map((r) => r.status).sort(byValue)).toEqual([200, 404]);
      expect((await balances()).investableCents).toBe('54960');
    });

    it("hides another user's earmark", async () => {
      const { token } = await registerUser(app);

      await release(token).expect(404);

      expect((await balances()).earmarkedCents).toBe('54960');
    });
  });
});
