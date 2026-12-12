import type { INestApplication } from '@nestjs/common';
import { bearer, createTestApp, http, resetDatabase } from './support/app.js';
import { registerUser } from './support/fixtures.js';

// The test environment has no IOL credentials, so these endpoints must fail
// loudly instead of answering a fixture balance.
describe('IOL account (not configured)', () => {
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
    await http(app).get('/iol/account').expect(401);
    await http(app).get('/iol/activities').expect(401);
  });

  it('answers 503 instead of a fake balance', async () => {
    const { token } = await registerUser(app);

    const account = await http(app)
      .get('/iol/account')
      .set(bearer(token))
      .expect(503);
    expect(account.body).toMatchObject({ code: 'IOL_NOT_CONFIGURED' });

    const activities = await http(app)
      .get('/iol/activities')
      .set(bearer(token))
      .expect(503);
    expect(activities.body).toMatchObject({ code: 'IOL_NOT_CONFIGURED' });
  });
});
