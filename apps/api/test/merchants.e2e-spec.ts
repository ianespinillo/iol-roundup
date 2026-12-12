import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { users } from '../src/db/schema.js';
import { seedMerchants } from '../src/db/seed.js';
import {
  bearer,
  createTestApp,
  database,
  http,
  resetDatabase,
} from './support/app.js';
import { registerUser } from './support/fixtures.js';

describe('merchants', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await resetDatabase(app);
    await seedMerchants(database(app));
  });

  const list = async (token: string) =>
    (await http(app).get('/merchants').set(bearer(token)).expect(200)).body
      .items as { id: string; name: string; instrument: unknown }[];

  it('lists 20 to 30 seeded merchants, with CEDEAR mappings only', async () => {
    const { token } = await registerUser(app);

    const items = await list(token);

    expect(items.length).toBeGreaterThanOrEqual(20);
    expect(items.length).toBeLessThanOrEqual(30);
    // Banco Galicia and YPF are Argentine stocks without a CEDEAR: no mapping.
    expect(items.filter((m) => m.instrument).length).toBe(10);
    expect(items.find((m) => m.name === "McDonald's")!.instrument).toEqual({
      symbol: 'MCD',
      market: 'bCBA',
      instrumentType: 'CEDEAR',
    });
  });

  it('can be seeded again without duplicating', async () => {
    const { token } = await registerUser(app);
    const before = await list(token);

    await seedMerchants(database(app));

    expect(await list(token)).toEqual(before);
  });

  it('needs a token', async () => {
    await http(app).get('/merchants').expect(401);
  });

  it('only lets an admin change the instrument mapping', async () => {
    const user = await registerUser(app);
    const admin = await registerUser(app);
    await database(app)
      .update(users)
      .set({ role: 'ADMIN' })
      .where(eq(users.id, admin.userId));
    const kiosk = (await list(user.token)).find((m) => !m.instrument)!;
    const path = `/admin/merchants/${kiosk.id}/instrument`;
    const body = { symbol: 'SPY', market: 'bCBA', instrumentType: 'ETF' };

    await http(app).put(path).send(body).expect(401);
    await http(app).put(path).set(bearer(user.token)).send(body).expect(403);
    await http(app).delete(path).set(bearer(user.token)).expect(403);

    const mapped = await http(app)
      .put(path)
      .set(bearer(admin.token))
      .send(body)
      .expect(200);
    expect(mapped.body.instrument).toEqual(body);

    const cleared = await http(app)
      .delete(path)
      .set(bearer(admin.token))
      .expect(200);
    expect(cleared.body.instrument).toBeNull();

    await http(app)
      .put(`/admin/merchants/${randomUUID()}/instrument`)
      .set(bearer(admin.token))
      .send(body)
      .expect(404);
  });
});
