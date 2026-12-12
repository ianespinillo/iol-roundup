import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import { withUserLock } from '../src/db/user-lock.js';
import {
  InsufficientBalanceError,
  LedgerService,
  UnbalancedJournalError,
} from '../src/wallet/ledger.service.js';
import {
  bearer,
  createTestApp,
  database,
  http,
  resetDatabase,
} from './support/app.js';
import { registerUser } from './support/fixtures.js';
import { journalSums } from './support/ledger.js';

describe('wallet and ledger', () => {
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

  const topUp = (token: string, amountCents: unknown) =>
    http(app).post('/wallet/top-up').set(bearer(token)).send({ amountCents });
  const balances = async (token: string) =>
    (await http(app).get('/wallet/balances').set(bearer(token)).expect(200))
      .body;

  it('credits SPENDABLE with a balanced journal', async () => {
    const { token } = await registerUser(app);

    const response = await topUp(token, '500000').expect(200);

    expect(response.body.spendableCents).toBe('500000');
    expect(await balances(token)).toEqual(response.body);
    expect(await journalSums(app)).toEqual([0n]);
  });

  it('adds up simultaneous top-ups', async () => {
    const { token } = await registerUser(app);

    await Promise.all(
      Array.from({ length: 8 }, () => topUp(token, '100').expect(200)),
    );

    expect((await balances(token)).spendableCents).toBe('800');
    expect(await journalSums(app)).toEqual(Array(8).fill(0n));
  });

  it("never shows or credits another user's wallet", async () => {
    const first = await registerUser(app);
    const second = await registerUser(app);

    await topUp(first.token, '100').expect(200);

    expect((await balances(second.token)).spendableCents).toBe('0');
  });

  it.each(['0', '-100', '10.50', 100, undefined, '1000000000001'])(
    'rejects the amount %j',
    async (amount) => {
      const { token } = await registerUser(app);
      await topUp(token, amount).expect(400);
      expect(await journalSums(app)).toEqual([]);
    },
  );

  it('needs a token', async () => {
    await http(app).get('/wallet/balances').expect(401);
    await http(app).post('/wallet/top-up').send({}).expect(401);
  });

  it('refuses unbalanced journals and overdrafts', async () => {
    const { userId } = await registerUser(app);
    const ledger = app.get(LedgerService);
    const post = (lines: Parameters<LedgerService['post']>[1]['lines']) =>
      withUserLock(database(app), userId, (tx) =>
        ledger.post(tx, {
          userId,
          refType: 'ADJUSTMENT',
          refId: randomUUID(),
          lines,
        }),
      );

    await expect(
      post([{ account: 'SPENDABLE', amountCents: 1n }]),
    ).rejects.toThrow(UnbalancedJournalError);
    await expect(
      post([
        { account: 'SPENDABLE', amountCents: -1n },
        { account: 'MERCHANT', amountCents: 1n },
      ]),
    ).rejects.toThrow(InsufficientBalanceError);
    expect(await journalSums(app)).toEqual([]);
  });

  it('has the database reject edits and unbalanced rows', async () => {
    const { token } = await registerUser(app);
    await topUp(token, '100').expect(200);
    const db = database(app);

    await expect(
      db.execute(sql`UPDATE ledger_entries SET amount_cents = 1`),
    ).rejects.toMatchObject({ cause: { message: /immutable/ } });
    await expect(
      db.execute(sql`DELETE FROM ledger_entries`),
    ).rejects.toMatchObject({ cause: { message: /immutable/ } });
    await expect(
      db.execute(sql`
        INSERT INTO ledger_entries (journal_id, account_id, amount_cents, ref_type, ref_id)
        SELECT gen_random_uuid(), account_id, 5, ref_type, ref_id FROM ledger_entries LIMIT 1
      `),
    ).rejects.toMatchObject({ cause: { message: /does not sum to zero/ } });
  });
});
