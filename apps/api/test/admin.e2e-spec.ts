import type { INestApplication } from '@nestjs/common';
import { Logger } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { mcpToolCalls, positions, users } from '../src/db/schema.js';
import { BROKER, type Broker } from '../src/execution/broker.js';
import { bearer, byValue, createTestApp, database, http, queue, resetDatabase } from './support/app.js';
import { allOrders, holdings, quotes, richShopper } from './support/execution.js';
import { registerUser } from './support/fixtures.js';
import { journalSums } from './support/ledger.js';
import { balancesOf, purchase, type Shopper } from './support/purchases.js';

describe('admin, portfolio and reconciliation', () => {
  let app: INestApplication;
  let shopper: Shopper;
  let admin: string;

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
    quotes(app).setPrice('MCD', 10_000n);
    shopper = await richShopper(app);
    const registered = await registerUser(app);
    admin = registered.token;
    await database(app)
      .update(users)
      .set({ role: 'ADMIN' })
      .where(eq(users.id, registered.userId));
  });
  afterEach(async () => {
    for (const sum of await journalSums(app)) expect(sum).toBe(0n);
  });

  const buy = async () => {
    await purchase(app, shopper).expect(201);
    await queue(app).drain();
  };
  const get = (path: string, token = admin) => http(app).get(path).set(bearer(token));
  const retry = (id: string, token = admin) =>
    http(app).post(`/admin/orders/${id}/retry`).set(bearer(token));
  const orders = async () => (await get('/admin/orders').expect(200)).body.items;
  const broker = () => app.get<Broker>(BROKER);

  describe('GET /portfolio', () => {
    it('values the positions of the caller at the last price', async () => {
      await buy();
      quotes(app).setPrice('MCD', 12_000n);

      const { body } = await get('/portfolio', shopper.token).expect(200);

      expect(body).toEqual({
        positions: [
          {
            symbol: 'MCD',
            market: 'bCBA',
            quantity: 5,
            costBasisCents: '50250',
            marketPriceCents: '12000',
            marketValueCents: '60000',
            resultCents: '9750',
          },
        ],
        totalCostCents: '50250',
        totalValueCents: '60000',
      });
      expect((await get('/portfolio').expect(200)).body.positions).toEqual([]);
    });

    it('shows a loss, and no price when there is no quote', async () => {
      await buy();
      quotes(app).setPrice('MCD', 9_000n);
      expect((await get('/portfolio', shopper.token)).body.positions[0].resultCents).toBe('-5250');

      vi.spyOn(quotes(app), 'quote').mockRejectedValue(new Error('down'));
      const { body } = await get('/portfolio', shopper.token).expect(200);

      expect(body.positions[0]).toMatchObject({
        marketPriceCents: null,
        marketValueCents: null,
        resultCents: null,
      });
      expect(body.totalValueCents).toBe('50250');
    });
  });

  it('is closed to other users', async () => {
    await get('/admin/orders', shopper.token).expect(403);
    await get('/admin/reconciliation', shopper.token).expect(403);
    await retry('00000000-0000-4000-8000-000000000000', shopper.token).expect(403);
  });

  it('lists orders with their owner and raw response', async () => {
    await buy();

    expect(await orders()).toMatchObject([
      {
        userId: shopper.userId,
        symbol: 'MCD',
        status: 'FILLED',
        intentStatus: 'DONE',
        rawResponse: { placement: { mode: 'paper' } },
      },
    ]);
  });

  describe('reconciliation', () => {
    it('matches the omnibus account with the subledgers', async () => {
      await buy();
      await buy();

      const { body } = await get('/admin/reconciliation').expect(200);

      expect(body.items).toEqual([
        { symbol: 'MCD', market: 'bCBA', omnibusQuantity: 10, subledgerQuantity: 10, difference: 0 },
      ]);
    });

    it('shows a difference, and the daily job reports it', async () => {
      await buy();
      await database(app).update(positions).set({ quantity: 4 });
      const warn = vi.spyOn(Logger.prototype, 'warn');

      const { body } = await get('/admin/reconciliation').expect(200);
      await queue(app).run('reconciliation.daily', {});

      expect(body.items[0]).toMatchObject({ omnibusQuantity: 5, subledgerQuantity: 4, difference: 1 });
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('MCD'));
    });
  });

  describe('retry', () => {
    const failPlacing = async () => {
      const spy = vi.spyOn(broker(), 'place').mockRejectedValue(new Error('broker down'));
      await buy();
      spy.mockRestore();
      return (await orders())[0];
    };

    it('orders a failed intent again', async () => {
      const failed = await failPlacing();
      expect(failed).toMatchObject({ status: 'REJECTED', intentStatus: 'FAILED' });

      const { body } = await retry(failed.id).expect(200);
      expect(body.intentStatus).toBe('PENDING');
      await queue(app).drain();

      expect(await holdings(app)).toEqual({ MCD: 5 });
      expect(await balancesOf(app, shopper)).toMatchObject({
        reservedCents: '0',
        carryOverCents: '4710',
      });
      const transaction = await get(`/transactions/${body.transactionId}`, shopper.token).expect(200);
      expect(transaction.body.status).toBe('SETTLED');
    });

    it('retries once when asked twice at the same time', async () => {
      const failed = await failPlacing();

      const responses = await Promise.all([retry(failed.id), retry(failed.id)]);
      await queue(app).drain();

      expect(responses.map((r) => r.status).sort(byValue)).toEqual([200, 409]);
      expect(await holdings(app)).toEqual({ MCD: 5 });
      expect(await allOrders(app)).toHaveLength(2);
    });

    it('only asks for the status again when the order may have filled', async () => {
      const spy = vi.spyOn(broker(), 'status').mockRejectedValue(new Error('timeout'));
      await buy();
      spy.mockRestore();
      const [order] = await orders();

      await retry(order.id).expect(200);
      await queue(app).drain();

      expect(await allOrders(app)).toHaveLength(1);
      expect(await holdings(app)).toEqual({ MCD: 5 });
    });

    it('refuses an order that is not failed', async () => {
      await buy();
      const [order] = await orders();

      const { body } = await retry(order.id).expect(409);

      expect(body.code).toBe('NOT_RETRYABLE');
      await retry('00000000-0000-4000-8000-000000000000').expect(404);
    });
  });

  it('lists MCP tool calls, newest first, for admins only', async () => {
    const userId = shopper.userId;
    await database(app)
      .insert(mcpToolCalls)
      .values([
        { userId, tool: 'get_quote', input: { symbol: 'MCD' }, durationMs: 12, createdAt: new Date('2026-12-11T10:00:00Z') },
        { userId, tool: 'place_order', durationMs: 0, error: 'denied', createdAt: new Date('2026-12-11T11:00:00Z') },
      ]);

    const { body } = await get('/admin/mcp').expect(200);

    expect(body.items.map((call: { tool: string }) => call.tool)).toEqual(['place_order', 'get_quote']);
    expect(body.items[0]).toMatchObject({ userId, error: 'denied', input: null, durationMs: 0 });
    expect(body.items[1]).toMatchObject({ error: null, input: { symbol: 'MCD' } });
    await get('/admin/mcp', shopper.token).expect(403);
  });

});

