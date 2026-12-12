import type { INestApplication } from '@nestjs/common';
import { bearer, byValue, createTestApp, http, resetDatabase } from './support/app.js';
import { registerUser } from './support/fixtures.js';
import { routeBody } from './support/routes.js';

describe('routes', () => {
  let app: INestApplication;
  let token: string;
  let other: string;

  beforeAll(async () => {
    app = await createTestApp();
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(async () => {
    await resetDatabase(app);
    ({ token } = await registerUser(app));
    ({ token: other } = await registerUser(app));
  });

  const create = (body: object = routeBody()) =>
    http(app).post('/routes').set(bearer(token)).send(body);
  const list = async () =>
    (await http(app).get('/routes').set(bearer(token)).expect(200)).body.items;
  const strategy = async () =>
    (await http(app).get('/strategy').set(bearer(token)).expect(200)).body;

  it('creates a route at version 1 and reads it back', async () => {
    const { body } = await create(
      routeBody(undefined, { canvasState: { zoom: 1.5 } }),
    ).expect(201);

    expect(body).toMatchObject({
      name: 'Mi ruta',
      version: 1,
      isActive: false,
      canvasState: { zoom: 1.5 },
      residual: { mode: 'NEXT_TRANSACTION' },
    });
    const read = await http(app)
      .get(`/routes/${body.id}`)
      .set(bearer(token))
      .expect(200);
    expect(read.body).toEqual(body);
    expect(await list()).toEqual([body]);
  });

  it('rejects a broken graph or a missing residual', async () => {
    const unbalanced = await create(routeBody([['SPY', 60]])).expect(400);
    const { residual: _residual, ...missing } = routeBody();
    await create(missing).expect(400);

    expect(unbalanced.body.code).toBe('VALIDATION_ERROR');
    expect(unbalanced.body.issues[0].message).toMatch(/add up to 60/);
    expect(await list()).toEqual([]);
  });

  it('rejects symbols that do not exist, in leaves and targets', async () => {
    const leaf = await create(routeBody([['NOPE', 100]])).expect(400);
    const target = await create(
      routeBody(undefined, {
        residual: { mode: 'TARGET', symbol: 'ZZZ', market: 'bCBA' },
      }),
    ).expect(400);
    const body = routeBody([['SPY', 100]]);
    Object.assign(body.graph.nodes[1]!, {
      residual: { mode: 'TARGET', symbol: 'YYY', market: 'bCBA' },
    });
    const override = await create(body).expect(400);

    expect(leaf.body.code).toBe('UNKNOWN_SYMBOL');
    expect(leaf.body.issues[0].path).toBe('graph.nodes.n1.symbol');
    expect(target.body.issues[0].path).toBe('residual.symbol');
    expect(override.body.issues[0].path).toBe('graph.nodes.n1.residual.symbol');
    expect(await list()).toEqual([]);
  });

  it('edits with the current version and answers 409 to a stale one', async () => {
    const { body } = await create().expect(201);
    const edit = (name: string, version: number) =>
      http(app)
        .put(`/routes/${body.id}`)
        .set(bearer(token))
        .send({ ...routeBody(), name, version });

    const first = await edit('Nueva', 1).expect(200);
    const stale = await edit('Vieja', 1).expect(409);

    expect(first.body).toMatchObject({ name: 'Nueva', version: 2 });
    expect(stale.body.code).toBe('VERSION_CONFLICT');
    expect((await list())[0].name).toBe('Nueva');
  });

  it('lets only one of two simultaneous edits win', async () => {
    const { body } = await create().expect(201);

    const responses = await Promise.all(
      ['A', 'B'].map((name) =>
        http(app)
          .put(`/routes/${body.id}`)
          .set(bearer(token))
          .send({ ...routeBody(), name, version: 1 }),
      ),
    );

    expect(responses.map((response) => response.status).sort(byValue)).toEqual([200, 409]);
  });

  it('keeps one route active', async () => {
    const first = (await create().expect(201)).body;
    const second = (await create().expect(201)).body;
    const activate = (id: string) =>
      http(app).post(`/routes/${id}/activate`).set(bearer(token));

    await activate(first.id).expect(200);
    const { body } = await activate(second.id).expect(200);

    expect(body.isActive).toBe(true);
    expect((await strategy()).activeRouteId).toBe(second.id);
    expect((await list()).filter((route: { isActive: boolean }) => route.isActive))
      .toHaveLength(1);
  });

  it('deletes a route and leaves none active', async () => {
    const { body } = await create().expect(201);
    await http(app).post(`/routes/${body.id}/activate`).set(bearer(token)).expect(200);

    await http(app).delete(`/routes/${body.id}`).set(bearer(token)).expect(204);

    expect(await list()).toEqual([]);
    expect((await strategy()).activeRouteId).toBeNull();
  });

  it("hides another user's routes", async () => {
    const { body } = await create().expect(201);
    const as = bearer(other);

    await http(app).get(`/routes/${body.id}`).set(as).expect(404);
    await http(app)
      .put(`/routes/${body.id}`)
      .set(as)
      .send({ ...routeBody(), version: 1 })
      .expect(404);
    await http(app).post(`/routes/${body.id}/activate`).set(as).expect(404);
    await http(app).delete(`/routes/${body.id}`).set(as).expect(404);
    expect((await http(app).get('/routes').set(as).expect(200)).body.items).toEqual([]);
  });
});
