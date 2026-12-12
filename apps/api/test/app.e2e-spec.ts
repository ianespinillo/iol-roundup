import type { INestApplication } from '@nestjs/common';
import { QUOTE_PROVIDER, type QuoteProvider } from '../src/market/quote-provider.js';
import { createTestApp, database, http } from './support/app.js';

describe('application', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('answers the public health check', async () => {
    await http(app)
      .get('/health')
      .expect(200, { status: 'ok', postgres: 'up', iol: 'disabled' });
  });

  it('reports an IOL outage without failing the check', async () => {
    const provider = app.get<QuoteProvider>(QUOTE_PROVIDER);
    const spy = vi.spyOn(provider, 'health').mockResolvedValue('down');

    await http(app)
      .get('/health')
      .expect(200, { status: 'degraded', postgres: 'up', iol: 'down' });
    spy.mockRestore();
  });

  it('answers 503 when PostgreSQL does not', async () => {
    const spy = vi
      .spyOn(database(app), 'execute')
      .mockRejectedValueOnce(new Error('connection refused'));

    const { body } = await http(app).get('/health').expect(503);

    expect(body).toMatchObject({ status: 'degraded', postgres: 'down' });
    spy.mockRestore();
  });

  it('allows the web origin through CORS', async () => {
    const response = await http(app)
      .options('/me')
      .set('Origin', 'http://localhost:3000')
      .set('Access-Control-Request-Method', 'GET')
      .expect(204);
    expect(response.headers['access-control-allow-origin']).toBe(
      'http://localhost:3000',
    );
  });
});
