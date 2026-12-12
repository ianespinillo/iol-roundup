import type { INestApplication } from '@nestjs/common';
import { bearer, createTestApp, http, resetDatabase } from './support/app.js';
import { registerUser } from './support/fixtures.js';

const update = {
  roundingLevel: 'MIL',
  fixedAmountCents: '25000',
  destinationMode: 'MERCHANT_PERCENT',
  merchantPercent: 30,
  fallbackResidual: { mode: 'TARGET', symbol: 'KO', market: 'bCBA' },
  defaultSymbol: 'QQQ',
};

describe('strategy', () => {
  let app: INestApplication;
  let token: string;

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await resetDatabase(app);
    ({ token } = await registerUser(app));
  });

  const read = async (as = token) =>
    (await http(app).get('/strategy').set(bearer(as)).expect(200)).body;
  const put = (body: unknown) =>
    http(app).put('/strategy').set(bearer(token)).send(body as object);

  it('starts with the default strategy', async () => {
    expect(await read()).toEqual({
      roundingLevel: 'CENTENA',
      fixedAmountCents: '0',
      destinationMode: 'MERCHANT_FIRST',
      merchantPercent: 100,
      fallbackResidual: { mode: 'NEXT_TRANSACTION' },
      defaultSymbol: 'SPY',
      activeRouteId: null,
    });
  });

  it('saves the whole strategy of the caller only', async () => {
    const other = await registerUser(app);

    const { body } = await put(update).expect(200);

    expect(body).toEqual({ ...update, activeRouteId: null });
    expect(await read()).toEqual(body);
    expect((await read(other.token)).roundingLevel).toBe('CENTENA');
  });

  it('rejects symbols that do not exist and changes nothing', async () => {
    const before = await read();

    const unknownDefault = await put({ ...update, defaultSymbol: 'NOPE' }).expect(400);
    const unknownTarget = await put({
      ...update,
      fallbackResidual: { mode: 'TARGET', symbol: 'ZZZ', market: 'bCBA' },
    }).expect(400);

    expect(unknownDefault.body).toMatchObject({
      code: 'UNKNOWN_SYMBOL',
      issues: [{ path: 'defaultSymbol' }],
    });
    expect(unknownTarget.body.issues[0].path).toBe('fallbackResidual.symbol');
    expect(await read()).toEqual(before);
  });

  it('rejects values out of range', async () => {
    await put({ ...update, merchantPercent: 101 }).expect(400);
    await put({ ...update, fixedAmountCents: '-1' }).expect(400);
    await put({ ...update, fixedAmountCents: '1000000000001' }).expect(400);
  });
});
