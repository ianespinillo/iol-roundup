import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { bearer, createTestApp, http, resetDatabase } from './support/app.js';
import { registerUser } from './support/fixtures.js';

// No IOL credentials in the test environment: the screen may browse nothing
// and must not fabricate data or send an order.
const order = {
  symbol: 'GGAL',
  market: 'BCBA',
  side: 'buy',
  orderType: 'limit',
  quantity: 1,
  limitPriceCents: '599000',
  settlementTerm: 'T1',
};

describe('trading (not configured)', () => {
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

  it('requires a session', async () => {
    await http(app).get('/trading/config').expect(401);
    await http(app).post('/trading/orders').send(order).expect(401);
  });

  it('reports trading disabled with the reason', async () => {
    const { token } = await registerUser(app);

    const response = await http(app)
      .get('/trading/config')
      .set(bearer(token))
      .expect(200);

    expect(response.body).toMatchObject({
      enabled: false,
      reason: 'IOL credentials are not configured',
      maxOrderCents: '1000000000',
    });
  });

  it('answers 503 instead of a fake asset list', async () => {
    const { token } = await registerUser(app);

    const assets = await http(app)
      .get('/trading/assets?country=AR&type=bonos&panel=argbonostodos&term=T0')
      .set(bearer(token))
      .expect(503);
    expect(assets.body).toMatchObject({ code: 'IOL_NOT_CONFIGURED' });

    const quote = await http(app)
      .get('/trading/quote/GGAL?market=BCBA&term=T0')
      .set(bearer(token))
      .expect(503);
    expect(quote.body).toMatchObject({ code: 'IOL_NOT_CONFIGURED' });
  });

  it('refuses an order before touching IOL', async () => {
    const { token } = await registerUser(app);

    const response = await http(app)
      .post('/trading/orders')
      .set(bearer(token))
      .set('Idempotency-Key', randomUUID())
      .send(order)
      .expect(409);

    expect(response.body).toMatchObject({ code: 'TRADING_DISABLED' });
  });

  it('rejects an invalid order body', async () => {
    const { token } = await registerUser(app);

    const response = await http(app)
      .post('/trading/orders')
      .set(bearer(token))
      .set('Idempotency-Key', randomUUID())
      .send({ ...order, quantity: undefined, limitPriceCents: undefined })
      .expect(400);

    expect(response.body).toMatchObject({ code: 'VALIDATION_ERROR' });
  });
});
