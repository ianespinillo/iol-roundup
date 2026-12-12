import type { INestApplication } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { cards, strategies, transactions } from '../src/db/schema.js';
import {
  bearer,
  byValue,
  createTestApp,
  database,
  http,
  resetDatabase,
} from './support/app.js';
import { journalSums } from './support/ledger.js';
import {
  balancesOf,
  fund,
  newShopper,
  purchase,
  type Shopper,
} from './support/purchases.js';

describe('purchases and coverage (planning 5.1)', () => {
  let app: INestApplication;
  let shopper: Shopper;

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await resetDatabase(app);
    shopper = await newShopper(app);
  });

  const expectBalancedLedger = async () => {
    for (const sum of await journalSums(app)) expect(sum).toBe(0n);
  };

  it('row 1: covers the investment from SPENDABLE', async () => {
    await fund(app, shopper.userId, { spendable: 500_000n });

    const { body } = await purchase(app, shopper).expect(201);

    expect(body).toMatchObject({
      status: 'ALLOCATED',
      cardId: shopper.cardId,
      amountCents: '135040',
      roundedCents: '140000',
      roundupCents: '4960',
      fixedCents: '50000',
      investableCents: '54960',
      carryInCents: '0',
      shortfallCents: '0',
      declineReason: null,
      intents: [{ symbol: 'MCD', amountCents: '54960', status: 'PENDING' }],
      orders: [],
    });
    expect(await balancesOf(app, shopper)).toMatchObject({
      spendableCents: '310000',
      investableCents: '54960',
      investableFreeCents: '0',
    });
    await expectBalancedLedger();
  });

  it('row 2: covers from SPENDABLE, CARRY_OVER and free INVESTABLE', async () => {
    await fund(app, shopper.userId, {
      spendable: 150_000n,
      carryOver: 30_000n,
      investable: 20_000n,
    });

    const { body } = await purchase(app, shopper).expect(201);

    expect(body.status).toBe('ALLOCATED');
    expect(body.investableCents).toBe('54960');
    expect(body.fundingBreakdown).toEqual({
      requiredCents: '54960',
      spendableCents: '14960',
      carryOverCents: '30000',
      investableCents: '10000',
      carryInCents: '0',
      shortfallCents: '0',
      balancesBefore: {
        spendableCents: '14960',
        carryOverCents: '30000',
        investableFreeCents: '20000',
      },
    });
    expect(await balancesOf(app, shopper)).toMatchObject({
      spendableCents: '0',
      carryOverCents: '0',
      investableCents: '64960',
      investableFreeCents: '10000',
    });
    await expectBalancedLedger();
  });

  it('row 3: approves and cancels the investment, short $400,00', async () => {
    await fund(app, shopper.userId, {
      spendable: 140_000n,
      carryOver: 10_000n,
    });

    const { body } = await purchase(app, shopper).expect(201);

    expect(body).toMatchObject({
      status: 'INVESTMENT_CANCELLED',
      shortfallCents: '40000',
      investableCents: '0',
      carryInCents: '0',
      declineReason: null,
    });
    expect(await balancesOf(app, shopper)).toMatchObject({
      spendableCents: '4960',
      carryOverCents: '10000',
      investableCents: '0',
    });
    await expectBalancedLedger();
  });

  it('row 4: declines without moving money', async () => {
    await fund(app, shopper.userId, { spendable: 100_000n });

    const { body } = await purchase(app, shopper).expect(201);

    expect(body).toMatchObject({
      status: 'DECLINED',
      declineReason: 'INSUFFICIENT_FUNDS',
      investableCents: '0',
      fundingBreakdown: null,
    });
    expect((await balancesOf(app, shopper)).spendableCents).toBe('100000');
    expect(await journalSums(app)).toEqual([0n]);
  });

  it('adds the CARRY_OVER left after coverage to the purchase', async () => {
    await fund(app, shopper.userId, {
      spendable: 500_000n,
      carryOver: 32_000n,
    });

    const { body } = await purchase(app, shopper).expect(201);

    expect(body).toMatchObject({
      carryInCents: '32000',
      investableCents: '86960',
    });
    expect(await balancesOf(app, shopper)).toMatchObject({
      carryOverCents: '0',
      investableCents: '86960',
    });
  });

  it('does not reuse money already set aside for another purchase', async () => {
    await fund(app, shopper.userId, { spendable: 325_040n });
    await purchase(app, shopper).expect(201);

    // Exactly the expense is left in SPENDABLE; INVESTABLE is committed.
    const { body } = await purchase(app, shopper).expect(201);

    expect(body).toMatchObject({
      status: 'INVESTMENT_CANCELLED',
      shortfallCents: '54960',
    });
  });

  it('invests nothing when there is nothing to add', async () => {
    await database(app)
      .update(strategies)
      .set({ roundingLevel: 'NONE', fixedAmountCents: 0n })
      .where(eq(strategies.userId, shopper.userId));
    await fund(app, shopper.userId, { spendable: 135_040n });

    const { body } = await purchase(app, shopper).expect(201);

    expect(body).toMatchObject({ status: 'ROUNDED', investableCents: '0' });
  });

  describe('two purchases at the same time', () => {
    // The first purchase ever creates the MERCHANT account, and waiting on
    // that insert would serialise the two by accident and hide a missing lock.
    beforeEach(async () => {
      const other = await newShopper(app);
      await fund(app, other.userId, { spendable: 500_000n });
      await purchase(app, other).expect(201);
    });

    it('approves only the one there is money for', async () => {
      await fund(app, shopper.userId, { spendable: 190_000n });

      const responses = await Promise.all(
        Array.from({ length: 5 }, () => purchase(app, shopper).expect(201)),
      );

      expect(responses.map((r) => r.body.status).sort(byValue)).toEqual([
        'ALLOCATED',
        'DECLINED',
        'DECLINED',
        'DECLINED',
        'DECLINED',
      ]);
      expect(await balancesOf(app, shopper)).toMatchObject({
        spendableCents: '0',
        investableCents: '54960',
      });
      await expectBalancedLedger();
    });

    it('covers only one investment when the rest is for the expenses', async () => {
      await fund(app, shopper.userId, { spendable: 325_040n });

      const responses = await Promise.all([
        purchase(app, shopper).expect(201),
        purchase(app, shopper).expect(201),
      ]);

      expect(responses.map((r) => r.body.status).sort(byValue)).toEqual([
        'ALLOCATED',
        'INVESTMENT_CANCELLED',
      ]);
      const balances = await balancesOf(app, shopper);
      expect(BigInt(balances.spendableCents)).toBeGreaterThanOrEqual(0n);
      expect(balances.investableCents).toBe('54960');
      await expectBalancedLedger();
    });
  });

  describe('idempotency', () => {
    beforeEach(async () => {
      await fund(app, shopper.userId, { spendable: 1_000_000n });
    });

    it('returns the first result and charges once', async () => {
      const first = await purchase(app, shopper, { key: 'k-1' }).expect(201);
      const replay = await purchase(app, shopper, { key: 'k-1' }).expect(201);

      expect(replay.body).toEqual(first.body);
      expect((await balancesOf(app, shopper)).spendableCents).toBe('810000');
      expect(await database(app).select().from(transactions)).toHaveLength(1);
    });

    it('charges once when the retries arrive together', async () => {
      const responses = await Promise.all(
        Array.from({ length: 4 }, () =>
          purchase(app, shopper, { key: 'k-1' }).expect(201),
        ),
      );

      expect(new Set(responses.map((r) => r.body.id)).size).toBe(1);
      expect((await balancesOf(app, shopper)).spendableCents).toBe('810000');
    });

    it('refuses a key reused for a different purchase', async () => {
      await purchase(app, shopper, { key: 'k-1' }).expect(201);

      const { body } = await purchase(app, shopper, {
        key: 'k-1',
        amountCents: '999',
      }).expect(409);

      expect(body.code).toBe('IDEMPOTENCY_KEY_REUSED');
    });

    it('keeps the keys of each user apart', async () => {
      const other = await newShopper(app);
      await fund(app, other.userId, { spendable: 1_000_000n });

      const first = await purchase(app, shopper, { key: 'k-1' }).expect(201);
      const second = await purchase(app, other, { key: 'k-1' }).expect(201);

      expect(second.body.id).not.toBe(first.body.id);
    });

    it('requires the Idempotency-Key header', async () => {
      const empty = await purchase(app, shopper, { key: '' }).expect(400);
      const missing = await http(app)
        .post('/simulator/purchase')
        .set(bearer(shopper.token))
        .send({ merchantId: shopper.merchantId, amountCents: '1' })
        .expect(400);

      expect(empty.body.code).toBe('VALIDATION_ERROR');
      expect(missing.body.code).toBe('VALIDATION_ERROR');
    });
  });

  describe('card checks', () => {
    beforeEach(async () => {
      await fund(app, shopper.userId, { spendable: 1_000_000n });
    });

    it('declines a frozen card', async () => {
      await database(app).update(cards).set({ status: 'FROZEN' });

      const { body } = await purchase(app, shopper).expect(201);

      expect(body).toMatchObject({
        status: 'DECLINED',
        declineReason: 'CARD_FROZEN',
      });
      expect((await balancesOf(app, shopper)).spendableCents).toBe('1000000');
    });

    it('declines over the daily limit, counting approved purchases', async () => {
      await database(app).update(cards).set({ dailyLimitCents: 270_080n });

      await purchase(app, shopper).expect(201);
      const exact = await purchase(app, shopper).expect(201);
      const over = await purchase(app, shopper, { amountCents: '1' });

      expect(exact.body.status).toBe('ALLOCATED');
      expect(over.body).toMatchObject({
        status: 'DECLINED',
        declineReason: 'DAILY_LIMIT',
      });
    });

    it("never charges another user's card", async () => {
      const other = await newShopper(app);
      await fund(app, other.userId, { spendable: 1_000_000n });

      const { body } = await purchase(app, shopper, {
        cardToken: other.cardToken,
      }).expect(404);

      expect(body.code).toBe('CARD_NOT_FOUND');
      expect((await balancesOf(app, other)).spendableCents).toBe('1000000');
    });

    it('accepts the own card token and rejects unknown merchants', async () => {
      await purchase(app, shopper, { cardToken: shopper.cardToken }).expect(201);
      await purchase(app, shopper, {
        merchantId: '00000000-0000-4000-8000-000000000000',
      }).expect(404);
    });
  });
});
