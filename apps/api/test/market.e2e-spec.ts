import type { INestApplication } from '@nestjs/common';
import { CATALOG } from '../src/market/catalog.js';
import { bearer, createTestApp, http, resetDatabase } from './support/app.js';
import { registerUser } from './support/fixtures.js';

describe('market data', () => {
  let app: INestApplication;
  let token: string;

  beforeAll(async () => {
    app = await createTestApp();
    await resetDatabase(app);
    ({ token } = await registerUser(app));
  });
  afterAll(async () => {
    await app.close();
  });

  it('quotes a symbol in cents', async () => {
    const { body } = await http(app)
      .get('/market/quote/SPY')
      .set(bearer(token))
      .expect(200);

    expect(body).toMatchObject({
      symbol: 'SPY',
      market: 'bCBA',
      lastCents: '2074000',
      askCents: '2074000',
    });
  });

  it('answers 404 for an unknown symbol and 401 without a token', async () => {
    const { body } = await http(app)
      .get('/market/quote/NOPE')
      .set(bearer(token))
      .expect(404);

    expect(body.code).toBe('SYMBOL_NOT_FOUND');
    await http(app).get('/market/quote/SPY').expect(401);
  });

  it('searches instruments', async () => {
    const { body } = await http(app)
      .get('/market/search?q=spy')
      .set(bearer(token))
      .expect(200);

    expect(body.items).toEqual([
      {
        symbol: 'SPY',
        market: 'bCBA',
        description: expect.any(String),
        instrumentType: 'CEDEAR',
      },
    ]);
    await http(app).get('/market/search').set(bearer(token)).expect(400);
  });

  it('lists every buyable instrument', async () => {
    const { body } = await http(app)
      .get('/market/instruments')
      .set(bearer(token))
      .expect(200);

    // Argentine stocks without a CEDEAR are not buyable in pesos.
    expect(body.items).toHaveLength(
      CATALOG.filter((item) => item.instrumentType !== 'ACCION').length,
    );
    expect(body.items[0]).toEqual({
      symbol: 'SPY',
      market: 'bCBA',
      description: 'SPDR S&P 500 ETF',
      instrumentType: 'CEDEAR',
    });
    await http(app).get('/market/instruments').expect(401);
  });
});
