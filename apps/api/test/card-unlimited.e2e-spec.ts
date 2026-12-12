import type { INestApplication } from '@nestjs/common';
import { createTestApp, resetDatabase } from './support/app.js';
import { journalSums } from './support/ledger.js';
import { balancesOf, fund, newShopper, purchase } from './support/purchases.js';

// The demo runtime defaults to the unlimited card; the planning tests keep it
// bounded. This file starts its own app with the demo behaviour.
describe('demo card (unlimited)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    vi.stubEnv('CARD_DEMO_UNLIMITED', 'true');
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
    vi.unstubAllEnvs();
  });
  beforeEach(async () => {
    await resetDatabase(app);
  });

  it('pays without funds and funds the round-up from IOL', async () => {
    const shopper = await newShopper(app);

    const { body } = await purchase(app, shopper).expect(201);

    expect(body).toMatchObject({
      status: 'ALLOCATED',
      declineReason: null,
      amountCents: '135040',
      roundupCents: '4960',
      fixedCents: '50000',
      investableCents: '54960',
      shortfallCents: '0',
      fundingBreakdown: {
        requiredCents: '54960',
        iolCents: '54960',
        spendableCents: '0',
        shortfallCents: '0',
      },
    });
    // The bank left the card with the demo buffer, not with zero.
    expect(await balancesOf(app, shopper)).toMatchObject({
      spendableCents: '10000000',
      investableCents: '54960',
    });
    for (const sum of await journalSums(app)) expect(sum).toBe(0n);
  });

  it('keeps paying from the card buffer without another top-up', async () => {
    const shopper = await newShopper(app);
    await purchase(app, shopper).expect(201);

    const { body } = await purchase(app, shopper).expect(201);

    expect(body.status).toBe('ALLOCATED');
    expect((await balancesOf(app, shopper)).spendableCents).toBe('9864960');
  });

  it('adds the previous CARRY_OVER to the IOL-funded investment', async () => {
    const shopper = await newShopper(app);
    await fund(app, shopper.userId, { carryOver: 32_000n });

    const { body } = await purchase(app, shopper).expect(201);

    expect(body).toMatchObject({
      carryInCents: '32000',
      investableCents: '86960',
      fundingBreakdown: {
        iolCents: '54960',
        carryInCents: '32000',
      },
    });
  });
});
