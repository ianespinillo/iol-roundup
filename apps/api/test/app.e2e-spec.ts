import type { INestApplication } from '@nestjs/common';
import { createTestApp, http } from './support/app.js';

describe('application', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });

  it('answers the public health check', async () => {
    await http(app).get('/health').expect(200, { status: 'ok' });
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
