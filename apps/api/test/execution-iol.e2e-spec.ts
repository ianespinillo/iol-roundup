import type { INestApplication } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { App } from 'supertest/types.js';
import { orders, users } from '../src/db/schema.js';
import { BROKER } from '../src/execution/broker.js';
import { IolBroker } from '../src/execution/iol-broker.js';
import { MARKET_CLOCK, type MarketClock } from '../src/execution/market-clock.js';
import { IolClient } from '../src/iol/iol-client.js';
import { bearer, createTestApp, database, http, queue, resetDatabase } from './support/app.js';
import { allOrders, holdings, quotes, richShopper, transaction } from './support/execution.js';
import { registerUser } from './support/fixtures.js';
import { iolCredentials, json, operation, stubIol } from './support/iol.js';
import { journalSums } from './support/ledger.js';
import { balancesOf, purchase, type Shopper } from './support/purchases.js';

describe('IOL execution with a stubbed IOL', () => {
  let app: INestApplication<App>;
  let shopper: Shopper;
  let admin: string;
  let iol = stubIol();
  let ceiling = 10_000_000n;

  beforeAll(async () => {
    app = await createTestApp((builder) =>
      builder.overrideProvider(BROKER).useFactory({
        factory: () => {
          const fetch: typeof globalThis.fetch = (input, init) => iol.fetch(input, init);
          return new IolBroker(
            new IolClient(iolCredentials, fetch),
            {
              get maxOrderCents() {
                return ceiling;
              },
            },
            fetch,
          );
        },
      }),
    );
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
    iol = stubIol();
    ceiling = 10_000_000n;
    shopper = await richShopper(app);
    const registered = await registerUser(app);
    admin = registered.token;
    await database(app).update(users).set({ role: 'ADMIN' }).where(eq(users.id, registered.userId));
  });
  afterEach(async () => {
    for (const sum of await journalSums(app)) expect(sum).toBe(0n);
  });

  const buy = async () => (await purchase(app, shopper).expect(201)).body as { id: string };
  const run = () => queue(app).drain();
  const read = (id: string) => transaction(app, shopper, id);
  const balances = () => balancesOf(app, shopper);
  const adminOrders = async () =>
    (await http(app).get('/admin/orders').set(bearer(admin)).expect(200)).body.items;
  const retry = (id: string, body?: object) =>
    http(app).post(`/admin/orders/${id}/retry`).set(bearer(admin)).send(body);
  const reserved = { investableCents: '0', reservedCents: '54960', carryOverCents: '0' };
  const rerunAll = async () => {
    for (const job of queue(app).history.slice()) await queue(app).run(job.name, job.data);
    await run();
  };
  const clock = () => vi.spyOn(app.get<MarketClock>(MARKET_CLOCK), 'isOpen');

  it('settles an order with the number, fills and fees of IOL', async () => {
    const { id } = await buy();
    await run();

    const detail = await read(id);
    expect(detail.status).toBe('SETTLED');
    expect(detail.orders).toMatchObject([
      {
        iolOrderNumber: '123',
        status: 'FILLED',
        filledQuantity: 5,
        avgPriceCents: '10000',
        feesCents: '300',
      },
    ]);
    expect(await holdings(app)).toEqual({ MCD: 5 });
    expect(await balances()).toMatchObject({ reservedCents: '0', carryOverCents: '4660' });
    const [row] = await adminOrders();
    expect(row).toMatchObject({ needsReview: false });
    expect(JSON.stringify(row.rawResponse)).not.toMatch(/secret-|test-only/);

    await rerunAll();
    expect(iol.sent()).toHaveLength(1);
  });

  it('commits that it is sending before it calls IOL', async () => {
    let seen: unknown;
    iol.replies.order = async () => {
      // Another connection: only committed rows are visible.
      [seen] = await allOrders(app);
      return json(200, { ok: true, numeroOperacion: 123 });
    };
    await buy();
    await run();

    expect(seen).toMatchObject({ sendState: 'SENDING', status: 'QUEUED_MARKET_CLOSED' });
  });

  it('sends once when the same job runs concurrently', async () => {
    await buy();
    await queue(app).step();
    const [place] = queue(app).pending.splice(0);

    await Promise.all(Array.from({ length: 4 }, () => queue(app).run(place!.name, place!.data)));
    await run();

    expect(iol.sent()).toHaveLength(1);
  });

  it.each([
    ['a timeout', () => Promise.reject(new DOMException('timed out', 'TimeoutError'))],
    ['a server error', () => json(502, {})],
    ['ok false', () => json(200, { ok: false, messages: [] })],
  ])('never sends again after %s until an admin says it was not placed', async (_name, reply) => {
    iol.replies.order = reply;
    const { id } = await buy();
    await run();
    await rerunAll();

    expect(iol.sent()).toHaveLength(1);
    expect(await balances()).toMatchObject(reserved);
    expect((await read(id)).status).toBe('FAILED');
    const [row] = await adminOrders();
    expect(row).toMatchObject({ needsReview: true, intentStatus: 'FAILED', status: 'SENT' });

    for (const body of [undefined, {}, { confirmedNotPlaced: false }]) {
      const refused = await retry(row.id, body).expect(409);
      expect(refused.body.code).toBe('CONFIRMATION_REQUIRED');
    }
    await run();
    expect(iol.sent()).toHaveLength(1);

    iol.replies.order = () => json(200, { ok: true, numeroOperacion: 123 });
    await retry(row.id, { confirmedNotPlaced: true }).expect(200);
    await run();

    expect(iol.sent()).toHaveLength(2);
    expect((await read(id)).status).toBe('SETTLED');
    expect(await holdings(app)).toEqual({ MCD: 5 });
    expect((await adminOrders()).map((item: { needsReview: boolean }) => item.needsReview)).toEqual([
      false,
      false,
    ]);
  });

  /** An order left mid send, as a process that died during the call leaves it. */
  const interrupted = async (ageMs: number) => {
    const open = clock().mockReturnValue(false);
    const { id } = await buy();
    await run();
    await database(app)
      .update(orders)
      .set({ sendState: 'SENDING', updatedAt: new Date(Date.now() - ageMs) });
    open.mockReturnValue(true);
    await queue(app).run('order.market-open', {});
    await queue(app).step();
    return id;
  };

  it('hands an interrupted send to an admin instead of sending it', async () => {
    const id = await interrupted(120_000);

    expect(iol.sent()).toHaveLength(0);
    expect((await read(id)).status).toBe('FAILED');
    expect(await adminOrders()).toMatchObject([{ needsReview: true }]);
    expect(await balances()).toMatchObject(reserved);
  });

  it('waits for a send that may still be in flight', async () => {
    const id = await interrupted(0);

    expect(iol.sent()).toHaveLength(0);
    expect((await read(id)).status).toBe('EXECUTING');
    expect(queue(app).pending).toMatchObject([{ name: 'order.place' }]);
    expect(queue(app).pending[0]!.delaySeconds).toBeGreaterThanOrEqual(60);
  });

  it('sends nothing above the ceiling and keeps the money reserved', async () => {
    ceiling = 100n;
    const { id } = await buy();
    await run();

    expect(iol.sent()).toHaveLength(0);
    expect((await read(id)).status).toBe('FAILED');
    expect(await adminOrders()).toMatchObject([{ needsReview: false, status: 'REJECTED' }]);
    expect(await balances()).toMatchObject(reserved);
  });

  it('does not send a refused order again by itself, but lets an admin retry it', async () => {
    iol.replies.order = () => json(400, {});
    const { id } = await buy();
    await run();

    expect(iol.sent()).toHaveLength(1);
    expect((await read(id)).status).toBe('FAILED');
    expect(await balances()).toMatchObject(reserved);

    iol.replies.order = () => json(200, { ok: true, numeroOperacion: 123 });
    const [row] = await adminOrders();
    await retry(row.id).expect(200);
    await run();
    expect((await read(id)).status).toBe('SETTLED');
  });

  it('books only what a cancelled order bought', async () => {
    iol.replies.status = () => json(200, operation('parcialmente_Terminada', [[2, 100]]));
    const { id } = await buy();
    await queue(app).step();
    await queue(app).step();
    await queue(app).step();

    expect((await read(id)).orders).toMatchObject([{ status: 'PARTIAL', filledQuantity: 2 }]);
    expect(await balances()).toMatchObject(reserved);

    iol.replies.status = () =>
      json(200, operation('cancelada', [[2, 100]], { arancelesARS: 1 }));
    await run();

    expect((await read(id)).status).toBe('PARTIALLY_SETTLED');
    expect((await read(id)).orders).toMatchObject([{ status: 'CANCELLED', filledQuantity: 2 }]);
    expect(await holdings(app)).toEqual({ MCD: 2 });
    expect(await balances()).toMatchObject({ reservedCents: '0', carryOverCents: '34860' });
  });

  it('keeps a working order SENT until IOL ends it', async () => {
    iol.replies.status = () => json(200, operation('en_Proceso'));
    const { id } = await buy();
    await queue(app).step();
    await queue(app).step();
    await queue(app).step();

    expect((await read(id)).orders).toMatchObject([{ status: 'SENT', filledQuantity: 0 }]);
    expect(queue(app).pending).toMatchObject([{ name: 'order.poll', delaySeconds: 30 }]);
  });

  it('does not replace an order that ended without buying', async () => {
    iol.replies.status = () => json(200, operation('cancelada'));
    const { id } = await buy();
    await run();

    expect(iol.sent()).toHaveLength(1);
    expect((await read(id)).status).toBe('FAILED');
    expect((await read(id)).orders).toMatchObject([{ status: 'CANCELLED', filledQuantity: 0 }]);
    expect(await balances()).toMatchObject(reserved);

    iol.replies.status = () => json(200, operation('terminada', [[5, 100]], { arancelesARS: 3 }));
    const [row] = await adminOrders();
    await retry(row.id).expect(200);
    await run();
    expect(iol.sent()).toHaveLength(2);
    expect((await read(id)).status).toBe('SETTLED');
  });
});
