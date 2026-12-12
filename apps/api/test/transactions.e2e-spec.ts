import type { INestApplication } from '@nestjs/common';
import {
  INVESTMENT_ALLOCATOR,
  type InvestmentAllocator,
} from '../src/allocation/investment-allocator.js';
import { APP_CONFIG, loadConfig } from '../src/config/config.js';
import { testEnv } from './env.js';
import {
  bearer,
  createTestApp,
  database,
  http,
  resetDatabase,
} from './support/app.js';
import { transactions } from '../src/db/schema.js';
import {
  balancesOf,
  fund,
  newShopper,
  purchase,
} from './support/purchases.js';

describe('transaction history', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await resetDatabase(app);
  });

  const list = (token: string, query = '') =>
    http(app).get(`/transactions${query}`).set(bearer(token));

  it('lists the own purchases, newest first, with pages and filters', async () => {
    const shopper = await newShopper(app);
    await fund(app, shopper.userId, { spendable: 200_000n });
    const approved = (await purchase(app, shopper).expect(201)).body;
    const declined = (await purchase(app, shopper).expect(201)).body;

    const all = (await list(shopper.token).expect(200)).body;
    expect(all).toMatchObject({ page: 1, pageSize: 20, total: 2 });
    expect(all.items.map((t: { id: string }) => t.id)).toEqual([
      declined.id,
      approved.id,
    ]);
    expect(all.items[0].merchant.name).toBe("McDonald's");

    const second = (await list(shopper.token, '?page=2&pageSize=1')).body;
    expect(second.items.map((t: { id: string }) => t.id)).toEqual([
      approved.id,
    ]);
    expect(second.total).toBe(2);

    const filtered = (
      await list(shopper.token, `?status=DECLINED&merchantId=${shopper.merchantId}`)
    ).body;
    expect(filtered.total).toBe(1);

    const later = new Date(Date.now() + 60_000).toISOString();
    expect((await list(shopper.token, `?from=${later}`)).body.total).toBe(0);
    await list(shopper.token, '?pageSize=1000').expect(400);
  });

  it('gives the trace with the strategy used, only to its owner', async () => {
    const shopper = await newShopper(app);
    const other = await newShopper(app);
    await fund(app, shopper.userId, { spendable: 500_000n });
    const { body } = await purchase(app, shopper).expect(201);
    const detail = (token: string) =>
      http(app).get(`/transactions/${body.id}`).set(bearer(token));

    const own = (await detail(shopper.token).expect(200)).body;

    expect(own).toEqual(body);
    expect(own.strategySnapshot).toMatchObject({
      strategy: { roundingLevel: 'CENTENA', fixedAmountCents: '50000' },
      route: null,
    });
    await detail(other.token).expect(404);
    expect((await list(other.token)).body.total).toBe(0);
  });

  it('has no simulator outside demo mode', async () => {
    const production = await createTestApp((builder) =>
      builder
        .overrideProvider(APP_CONFIG)
        .useValue(loadConfig({ ...testEnv, DEMO_MODE: 'false' })),
    );
    try {
      const shopper = await newShopper(production);
      await purchase(production, shopper).expect(404);
    } finally {
      await production.close();
    }
  });
});

describe('allocation hook', () => {
  const allocator = {
    allocate: vi.fn<InvestmentAllocator['allocate']>(),
    afterCommit: vi.fn<NonNullable<InvestmentAllocator['afterCommit']>>(),
  };
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp((builder) =>
      builder.overrideProvider(INVESTMENT_ALLOCATOR).useValue(allocator),
    );
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await resetDatabase(app);
    vi.resetAllMocks();
  });

  it('hands over every covered investment, once', async () => {
    const shopper = await newShopper(app);
    await fund(app, shopper.userId, { spendable: 500_000n });

    const first = await purchase(app, shopper, { key: 'k' }).expect(201);
    await purchase(app, shopper, { key: 'k' }).expect(201);

    expect(allocator.allocate).toHaveBeenCalledTimes(1);
    expect(allocator.allocate.mock.calls[0]![1]).toMatchObject({
      transactionId: first.body.id,
      userId: shopper.userId,
      merchantId: shopper.merchantId,
      amountCents: 135_040n,
      investableCents: 54_960n,
    });
    expect(allocator.afterCommit).toHaveBeenCalledExactlyOnceWith(
      first.body.id,
    );
  });

  it('is not called when the investment is cancelled or declined', async () => {
    const shopper = await newShopper(app);
    await fund(app, shopper.userId, { spendable: 140_000n });

    await purchase(app, shopper).expect(201);
    await purchase(app, shopper).expect(201);

    expect(allocator.allocate).not.toHaveBeenCalled();
  });

  it('rolls the whole purchase back when allocating fails', async () => {
    allocator.allocate.mockRejectedValue(new Error('boom'));
    const shopper = await newShopper(app);
    await fund(app, shopper.userId, { spendable: 500_000n });

    await purchase(app, shopper).expect(500);

    expect(await database(app).select().from(transactions)).toHaveLength(0);
    expect((await balancesOf(app, shopper)).spendableCents).toBe('500000');
    expect(allocator.afterCommit).not.toHaveBeenCalled();
  });
});
