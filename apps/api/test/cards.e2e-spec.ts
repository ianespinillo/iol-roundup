import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { isLuhnValid, TEST_BIN } from '../src/cards/pan.js';
import { cards, users } from '../src/db/schema.js';
import {
  bearer,
  byValue,
  createTestApp,
  database,
  http,
  resetDatabase,
} from './support/app.js';
import { registerUser } from './support/fixtures.js';

describe('cards (planning 5.5)', () => {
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

  const issue = (token: string) => http(app).post('/cards').set(bearer(token));
  const mine = (token: string) => http(app).get('/cards/me').set(bearer(token));
  const setStatus = (token: string, id: string, status: string) =>
    http(app)
      .patch(`/cards/${id}/status`)
      .set(bearer(token))
      .send({ status });

  it('issues a test card and shows the PAN and CVV once', async () => {
    const { token } = await registerUser(app);

    const issued = (await issue(token).expect(201)).body;

    expect(issued.pan).toMatch(new RegExp(`^${TEST_BIN}\\d{10}$`));
    expect(isLuhnValid(issued.pan)).toBe(true);
    expect(issued.cvv).toMatch(/^\d{3}$/);
    expect(issued.card).toMatchObject({
      status: 'ACTIVE',
      bin: TEST_BIN,
      last4: issued.pan.slice(-4),
      maskedPan: `**** **** **** ${issued.pan.slice(-4)}`,
      expiryYear: new Date().getUTCFullYear() + 3,
      dailyLimitCents: '50000000',
    });
    expect(issued.card.token).not.toContain(issued.pan);

    const shown = (await mine(token).expect(200)).body;
    expect(shown).toEqual(issued.card);
    expect(JSON.stringify(shown)).not.toContain(issued.pan);

    const [row] = await database(app).select().from(cards);
    expect(row!.panEncrypted.includes(issued.pan)).toBe(false);
    expect(row!.cvvHash).not.toBe(issued.cvv);
  });

  it('allows one card per user, even when asked twice at once', async () => {
    const { token } = await registerUser(app);

    const responses = await Promise.all([issue(token), issue(token)]);

    expect(responses.map((r) => r.status).sort(byValue)).toEqual([201, 409]);
    expect(await database(app).select().from(cards)).toHaveLength(1);
  });

  it('only issues cards to active users', async () => {
    const { token, userId } = await registerUser(app);
    await database(app)
      .update(users)
      .set({ status: 'PENDING' })
      .where(eq(users.id, userId));

    const response = await issue(token).expect(403);

    expect(response.body.code).toBe('USER_NOT_ACTIVE');
  });

  it('answers 404 before a card is issued', async () => {
    const { token } = await registerUser(app);
    await mine(token).expect(404);
  });

  it('freezes and reactivates the card', async () => {
    const { token } = await registerUser(app);
    const { card } = (await issue(token).expect(201)).body;

    const frozen = await setStatus(token, card.id, 'FROZEN').expect(200);
    expect(frozen.body.status).toBe('FROZEN');
    expect((await mine(token)).body.status).toBe('FROZEN');

    const active = await setStatus(token, card.id, 'ACTIVE').expect(200);
    expect(active.body.status).toBe('ACTIVE');

    await setStatus(token, card.id, 'CANCELLED').expect(400);
  });

  it("does not let anyone touch another user's card", async () => {
    const owner = await registerUser(app);
    const intruder = await registerUser(app);
    const { card } = (await issue(owner.token).expect(201)).body;

    await setStatus(intruder.token, card.id, 'FROZEN').expect(404);
    await setStatus(intruder.token, randomUUID(), 'FROZEN').expect(404);
    await setStatus(intruder.token, 'not-a-uuid', 'FROZEN').expect(400);
    await mine(intruder.token).expect(404);
    expect((await mine(owner.token)).body.status).toBe('ACTIVE');
  });
});
