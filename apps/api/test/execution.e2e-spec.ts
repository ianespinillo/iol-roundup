import type { INestApplication } from '@nestjs/common';
import { BROKER, type Broker } from '../src/execution/broker.js';
import { MARKET_CLOCK, type MarketClock } from '../src/execution/market-clock.js';
import { createTestApp, queue, resetDatabase } from './support/app.js';
import {
  activeRoute,
  allOrders,
  holdings,
  merchantId,
  quotes,
  richShopper,
  transaction,
} from './support/execution.js';
import { journalSums } from './support/ledger.js';
import { balancesOf, purchase, type Shopper } from './support/purchases.js';
import { routeBody } from './support/routes.js';

describe('paper execution (planning 5.3)', () => {
  let app: INestApplication;
  let shopper: Shopper;

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    vi.restoreAllMocks();
    await resetDatabase(app);
    queue(app).reset();
    quotes(app).resetPrices();
    // $100: five units fit in $549,60.
    quotes(app).setPrice('MCD', 10_000n);
    shopper = await richShopper(app);
  });
  afterEach(async () => {
    for (const sum of await journalSums(app)) expect(sum).toBe(0n);
  });

  const broker = () => app.get<Broker>(BROKER);
  const buy = async (options: Parameters<typeof purchase>[2] = {}) =>
    (await purchase(app, shopper, options).expect(201)).body as { id: string };
  const read = (id: string) => transaction(app, shopper, id);
  const balances = () => balancesOf(app, shopper);
  const run = () => queue(app).drain();

  it('settles a purchase with units in the subledger', async () => {
    const { id } = await buy();
    await run();

    const detail = await read(id);
    expect(detail.status).toBe('SETTLED');
    expect(detail.orders).toMatchObject([
      {
        symbol: 'MCD',
        quantity: 5,
        filledQuantity: 5,
        limitPriceCents: '10050',
        avgPriceCents: '10000',
        feesCents: '250',
        earmarkCents: '0',
        status: 'FILLED',
        iolOrderNumber: null,
      },
    ]);
    expect(detail.intents).toMatchObject([
      { status: 'DONE', residualCents: '4710', residualPolicy: { mode: 'NEXT_TRANSACTION' } },
    ]);
    expect(await holdings(app)).toEqual({ MCD: 5 });
    expect(await balances()).toMatchObject({
      investableCents: '0',
      reservedCents: '0',
      carryOverCents: '4710',
    });
  });

  it('keeps the money reserved while the order is working', async () => {
    const { id } = await buy();
    await queue(app).step();
    await queue(app).step();

    expect((await read(id)).status).toBe('EXECUTING');
    expect((await read(id)).orders[0].status).toBe('SENT');
    expect(await balances()).toMatchObject({
      investableCents: '0',
      reservedCents: '54960',
    });
  });

  it('does not buy twice when jobs run again', async () => {
    const { id } = await buy();
    await run();
    const before = { detail: await read(id), balances: await balances() };

    for (const job of queue(app).history) {
      await queue(app).run(job.name, job.data);
    }
    await run();

    expect(await read(id)).toEqual(before.detail);
    expect(await balances()).toEqual(before.balances);
    expect(await allOrders(app)).toHaveLength(1);
    expect(await holdings(app)).toEqual({ MCD: 5 });
  });

  it('places and fills once when the same job runs concurrently', async () => {
    await buy();
    await queue(app).step();
    const [place] = queue(app).pending.splice(0);

    await Promise.all(Array.from({ length: 4 }, () => queue(app).run(place!.name, place!.data)));
    expect(await allOrders(app)).toHaveLength(1);

    const [poll] = queue(app).pending.splice(0);
    await Promise.all(Array.from({ length: 4 }, () => queue(app).run(poll!.name, poll!.data)));

    expect(await holdings(app)).toEqual({ MCD: 5 });
    expect((await balances()).carryOverCents).toBe('4710');
  });

  it('settles simultaneous purchases without losing a cent', async () => {
    const bought = await Promise.all(Array.from({ length: 4 }, () => buy()));
    const jobs = queue(app).pending.splice(0);
    await Promise.all(jobs.map((job) => queue(app).run(job.name, job.data)));
    await run();

    for (const { id } of bought) {
      expect((await read(id)).status).toBe('SETTLED');
    }
    const invested = BigInt((await holdings(app)).MCD!) * 10_000n;
    const { carryOverCents, reservedCents, spendableCents } = await balances();
    expect(reservedCents).toBe('0');
    // Spent: four expenses, the units, 0,5% commission; the rest is still ours.
    const fees = (await allOrders(app)).reduce((sum, order) => sum + order.feesCents, 0n);
    expect(BigInt(spendableCents) + BigInt(carryOverCents) + invested + fees).toBe(
      100_000_000n - 4n * 135_040n,
    );
  });

  describe('closed market', () => {
    let open: boolean;
    beforeEach(() => {
      open = false;
      vi.spyOn(app.get<MarketClock>(MARKET_CLOCK), 'isOpen').mockImplementation(() => open);
    });

    it('queues the order and releases it at the open, once', async () => {
      const { id } = await buy();
      await run();
      await queue(app).run('order.market-open', {});
      await run();

      expect((await read(id)).orders).toMatchObject([{ status: 'QUEUED_MARKET_CLOSED' }]);
      expect((await read(id)).status).toBe('EXECUTING');
      expect((await balances()).reservedCents).toBe('54960');

      open = true;
      await Promise.all([
        queue(app).run('order.market-open', {}),
        queue(app).run('order.market-open', {}),
      ]);
      await run();

      expect((await read(id)).status).toBe('SETTLED');
      expect(await allOrders(app)).toHaveLength(1);
      expect(await holdings(app)).toEqual({ MCD: 5 });
    });

    it('orders again when the price ran past the limit overnight', async () => {
      const { id } = await buy();
      await run();

      quotes(app).setPrice('MCD', 20_000n);
      open = true;
      await queue(app).run('order.market-open', {});
      await run();

      const detail = await read(id);
      expect(detail.status).toBe('SETTLED');
      expect(detail.orders).toMatchObject([
        { status: 'REJECTED', filledQuantity: 0 },
        { status: 'FILLED', filledQuantity: 2, limitPriceCents: '20100' },
      ]);
      expect((await balances()).reservedCents).toBe('0');
    });
  });

  describe('failures', () => {
    it('retries a transient error and then settles', async () => {
      vi.spyOn(broker(), 'place').mockRejectedValueOnce(new Error('timeout'));
      const { id } = await buy();
      await run();

      expect((await read(id)).status).toBe('SETTLED');
      expect(await allOrders(app)).toHaveLength(1);
    });

    it('gives up after three retries with backoff and keeps the money reserved', async () => {
      const place = vi.spyOn(broker(), 'place').mockRejectedValue(new Error('broker down'));
      const { id } = await buy();
      await run();

      expect(place).toHaveBeenCalledTimes(4);
      const delays = queue(app).history.filter((job) => job.name === 'order.place').map((job) => job.delaySeconds);
      expect(delays).toEqual([0, 2, 4, 8]);
      const detail = await read(id);
      expect(detail.status).toBe('FAILED');
      expect(detail.intents).toMatchObject([{ status: 'FAILED' }]);
      expect(detail.orders).toMatchObject([{ status: 'REJECTED', quantity: 0 }]);
      expect(await balances()).toMatchObject({
        reservedCents: '54960',
        investableCents: '0',
        investableFreeCents: '0',
      });
    });

    it('never orders again while the status of an order is unknown', async () => {
      vi.spyOn(broker(), 'status').mockRejectedValue(new Error('timeout'));
      const { id } = await buy();
      await run();

      const detail = await read(id);
      expect(detail.status).toBe('FAILED');
      expect(detail.orders).toMatchObject([{ status: 'SENT' }]);
      expect((await balances()).reservedCents).toBe('54960');
      expect(await allOrders(app)).toHaveLength(1);
    });

    it('settles the filled part of a cancelled order', async () => {
      vi.spyOn(broker(), 'status')
        .mockResolvedValueOnce({ status: 'PARTIAL', filledQuantity: 1, avgPriceCents: 10_000n, feesCents: 50n, raw: {} })
        .mockResolvedValueOnce({ status: 'CANCELLED', filledQuantity: 2, avgPriceCents: 10_000n, feesCents: 100n, raw: {} });
      const { id } = await buy();
      await run();

      const detail = await read(id);
      expect(detail.status).toBe('PARTIALLY_SETTLED');
      expect(detail.orders).toMatchObject([{ status: 'CANCELLED', filledQuantity: 2 }]);
      expect(await holdings(app)).toEqual({ MCD: 2 });
      expect(await balances()).toMatchObject({ reservedCents: '0', carryOverCents: '34860' });
    });

    it('is partially settled when only one of two intents fails', async () => {
      await activeRoute(app, shopper, routeBody([['SPY', 50], ['AAPL', 50]]));
      quotes(app).setPrice('SPY', 10_000n);
      quotes(app).setPrice('AAPL', 10_000n);
      const real = broker().place.bind(broker());
      vi.spyOn(broker(), 'place').mockImplementation((order, quote) =>
        order.symbol === 'AAPL' ? Promise.reject(new Error('halted')) : real(order, quote),
      );
      const { id } = await buy({ merchantId: await merchantId(app, 'Kiosco La Esquina') });
      await run();

      expect((await read(id)).status).toBe('PARTIALLY_SETTLED');
      expect(await holdings(app)).toEqual({ SPY: 2 });
    });
  });
});
