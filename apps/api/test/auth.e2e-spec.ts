import type { INestApplication } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { users } from '../src/db/schema.js';
import { IDENTITY_VERIFIER } from '../src/users/identity-verifier.js';
import {
  bearer,
  createTestApp,
  database,
  http,
  resetDatabase,
} from './support/app.js';
import { newPerson, registerUser } from './support/fixtures.js';

describe('registration, login and profile', () => {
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

  it('registers an active user and returns a token', async () => {
    const person = newPerson({ dni: '30123456' });
    const response = await http(app)
      .post('/auth/register')
      .send(person)
      .expect(201);

    expect(response.body.token).toEqual(expect.any(String));
    expect(response.body.user).toMatchObject({
      email: person.email,
      status: 'ACTIVE',
      role: 'USER',
      dniMasked: '*****456',
    });
    expect(JSON.stringify(response.body)).not.toContain('30123456');
  });

  it('stores the DNI encrypted and hashed, and the password as argon2', async () => {
    const person = newPerson({ dni: '30123456' });
    await http(app).post('/auth/register').send(person).expect(201);

    const [row] = await database(app).select().from(users);
    expect(row!.dniEncrypted.includes('30123456')).toBe(false);
    expect(row!.dniHash).not.toContain('30123456');
    expect(row!.passwordHash).toMatch(/^\$argon2id\$/);
  });

  it('allows one user per DNI, ignoring a leading zero', async () => {
    await http(app)
      .post('/auth/register')
      .send(newPerson({ dni: '1234567' }))
      .expect(201);

    const response = await http(app)
      .post('/auth/register')
      .send(newPerson({ dni: '01234567' }))
      .expect(409);

    expect(response.body.code).toBe('DNI_ALREADY_REGISTERED');
    expect(await database(app).select().from(users)).toHaveLength(1);
  });

  it('rejects a repeated email', async () => {
    const person = newPerson();
    await http(app).post('/auth/register').send(person).expect(201);

    const response = await http(app)
      .post('/auth/register')
      .send(newPerson({ email: person.email.toUpperCase() }))
      .expect(409);

    expect(response.body.code).toBe('EMAIL_ALREADY_REGISTERED');
  });

  it.each(['123456', '123456789', '3012345a', '30.123.456'])(
    'rejects the DNI %s',
    async (dni) => {
      const response = await http(app)
        .post('/auth/register')
        .send(newPerson({ dni }))
        .expect(400);
      expect(response.body.code).toBe('VALIDATION_ERROR');
      expect(response.body.issues[0].path).toBe('dni');
    },
  );

  it('does not create a user the identity check rejects', async () => {
    const rejecting = await createTestApp((builder) =>
      builder
        .overrideProvider(IDENTITY_VERIFIER)
        .useValue({ verify: async () => false }),
    );
    try {
      const response = await http(rejecting)
        .post('/auth/register')
        .send(newPerson())
        .expect(422);
      expect(response.body.code).toBe('IDENTITY_NOT_VERIFIED');
      expect(await database(rejecting).select().from(users)).toHaveLength(0);
    } finally {
      await rejecting.close();
    }
  });

  it('logs in with the right password only', async () => {
    const person = newPerson();
    await http(app).post('/auth/register').send(person).expect(201);

    const ok = await http(app)
      .post('/auth/login')
      .send({ email: person.email, password: person.password })
      .expect(200);
    await http(app).get('/me').set(bearer(ok.body.token)).expect(200);

    for (const body of [
      { email: person.email, password: 'wrong-password' },
      { email: 'nobody@example.test', password: person.password },
    ]) {
      const response = await http(app).post('/auth/login').send(body).expect(401);
      expect(response.body.code).toBe('INVALID_CREDENTIALS');
    }
  });

  it('shows the profile, empty balances and the default strategy', async () => {
    const { token } = await registerUser(app);

    const response = await http(app).get('/me').set(bearer(token)).expect(200);

    expect(response.body.balances).toEqual({
      spendableCents: '0',
      investableCents: '0',
      investableFreeCents: '0',
      reservedCents: '0',
      carryOverCents: '0',
      earmarkedCents: '0',
    });
    expect(response.body.strategy).toEqual({
      roundingLevel: 'CENTENA',
      fixedAmountCents: '0',
      destinationMode: 'MERCHANT_FIRST',
      merchantPercent: 100,
      fallbackResidual: { mode: 'NEXT_TRANSACTION' },
      defaultSymbol: 'SPY',
      activeRouteId: null,
    });
  });

  it('requires a valid token by default', async () => {
    await http(app).get('/me').expect(401);
    await http(app).get('/me').set(bearer('not-a-token')).expect(401);
  });

  it('refuses a blocked user', async () => {
    const { token, userId } = await registerUser(app);
    await database(app)
      .update(users)
      .set({ status: 'BLOCKED' })
      .where(eq(users.id, userId));

    await http(app).get('/me').set(bearer(token)).expect(403);
  });
});
