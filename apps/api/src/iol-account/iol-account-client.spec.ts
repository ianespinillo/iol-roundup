import { IolAccountClient, IolAccountError } from './iol-account-client.js';

const credentials = {
  baseUrl: 'https://api.iolinversiones.com',
  username: 'test-only-user',
  password: 'test-only-password',
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status });

const tokenBody = (access: string) => ({
  data: {
    access_token: access,
    refresh_token: `refresh-${access}`,
    expires_in: 1200,
  },
  error: null,
});

const balancesBody = {
  data: {
    ars: {
      currency: 'ARS',
      totals: { t0: 10_000_000, t1: 0, t2: 0, t3: 0 },
      available: { t0: 10_000_000, t1: 0, t2: 0, t3: 0 },
      committed: { t0: 0, t1: 0, t2: 0, t3: 0 },
      available_for_withdrawal: 10_000_000,
    },
    usd: {
      currency: 'USD',
      totals: { t0: 10_000, t1: 0, t2: 0, t3: 0 },
      available: { t0: 10_000, t1: 0, t2: 0, t3: 0 },
      committed: { t0: 0, t1: 0, t2: 0, t3: 0 },
      available_for_withdrawal: 10_000,
    },
  },
  error: null,
};

const positionsBody = {
  data: {
    account: 'AR',
    currency: 'ARS',
    positions: [
      {
        instrument: { symbol: 'GGAL', name: 'Grupo Galicia', type: 'stock', currency: 'ARS' },
        quantity: 2,
        cost_basis: { average_entry_price: 5000, total_cost: 10000 },
        market_value: { current_price: 5990 },
        profit_loss: { unrealized_pl: 1980, unrealized_pl_percent: 19.8 },
        portfolio_weight_percent: 100,
      },
    ],
    positions_count: 1,
    total_market_value: 11980,
  },
  error: null,
};

const activity = {
  id: '17235',
  ticket_id: '0',
  activity_type: 'Deposit',
  activity_type_id: 3,
  account_type: 'CI AR$',
  trade_date: '2026-12-12T12:35:02.724',
  settlement_date: '2026-12-12T12:35:02.724',
  qty: 0,
  price: 0,
  currency: 'AR$',
  net_amount: 10_000_000,
  fees: { commission: 0, vat: 0, other: 0 },
  status: 'completed',
};

function stubIol() {
  const calls: { method: string; path: string; body: string; auth?: string }[] = [];
  let tokens = 0;
  let failNext = false;
  const impl = vi.fn(async (input: URL | string, init: RequestInit = {}) => {
    const url = new URL(input);
    const headers = (init.headers ?? {}) as Record<string, string>;
    calls.push({
      method: init.method ?? 'GET',
      path: url.pathname,
      body: (init.body as string | undefined) ?? '',
      auth: headers.authorization,
    });
    if (url.pathname === '/auth/token') {
      return json(200, tokenBody(`t${(tokens += 1)}`));
    }
    if (failNext) {
      failNext = false;
      return json(401, { data: null, error: { message: 'expired' } });
    }
    if (url.pathname.endsWith('/balances')) return json(200, balancesBody);
    if (url.pathname.endsWith('/positions')) return json(200, positionsBody);
    if (url.pathname.endsWith('/operations')) return json(200, { data: [], error: null });
    return json(200, { data: [activity], error: null });
  });
  return {
    calls,
    fetch: impl as unknown as typeof fetch,
    expireNext: () => {
      failNext = true;
    },
  };
}

describe('IOL account client', () => {
  it('logs in with a JSON password grant and reads the balances', async () => {
    const iol = stubIol();
    const client = new IolAccountClient(credentials, iol.fetch);

    const balances = await client.balances();

    expect(balances.ars?.totals?.t0).toBe(10_000_000);
    expect(iol.calls[0]).toMatchObject({ method: 'POST', path: '/auth/token' });
    expect(JSON.parse(iol.calls[0]!.body)).toEqual({
      grant_type: 'password',
      username: 'test-only-user',
      password: 'test-only-password',
    });
    expect(iol.calls[1]).toMatchObject({
      method: 'GET',
      path: '/broker/accounts/AR/balances',
      auth: 'Bearer t1',
    });
  });

  it('reads positions in ARS and activities with the date filters', async () => {
    const iol = stubIol();
    const client = new IolAccountClient(credentials, iol.fetch);

    const positions = await client.positions('ARS');
    const activities = await client.activities({
      startDate: '2026-11-12',
      endDate: '2026-12-12',
      movementType: 'all',
      state: 'all',
      currency: 'all',
    });

    expect(positions.positions_count).toBe(1);
    expect(activities).toHaveLength(1);
    const paths = iol.calls.map((call) => call.path);
    expect(paths).toContain('/broker/accounts/AR/positions');
    expect(paths).toContain('/broker/accounts/activities');
  });

  it('reuses the token, then refreshes it before it expires', async () => {
    let now = 0;
    const iol = stubIol();
    const client = new IolAccountClient(credentials, iol.fetch, () => now);

    await client.balances();
    now = 1_000_000;
    await client.balances();
    expect(iol.calls.filter((call) => call.path === '/auth/token')).toHaveLength(1);

    now = 1_150_000;
    await client.balances();

    expect(JSON.parse(iol.calls.at(-2)!.body)).toMatchObject({
      grant_type: 'refresh_token',
    });
    expect(iol.calls.at(-1)!.auth).toBe('Bearer t2');
  });

  it('retries once with a new token after a 401', async () => {
    const iol = stubIol();
    const client = new IolAccountClient(credentials, iol.fetch);
    await client.balances();
    iol.expireNext();

    const balances = await client.balances();

    expect(balances.ars?.totals?.t0).toBe(10_000_000);
    expect(iol.calls.at(-1)!.auth).toBe('Bearer t2');
  });

  it('only ever posts to the token endpoint', async () => {
    const iol = stubIol();
    const client = new IolAccountClient(credentials, iol.fetch);
    await client.balances();

    for (const call of iol.calls) {
      if (call.method !== 'GET') expect(call.path).toBe('/auth/token');
    }
  });

  it('never puts the password in an error message', async () => {
    const iol = stubIol();
    const client = new IolAccountClient(credentials, iol.fetch);
    const error = await client
      .balances()
      .then(() => new Error('unexpected success'))
      .catch((reason: Error) => reason);

    expect(error.message).not.toContain('test-only');
  });

  it.each(['http://api.iolinversiones.com', 'https://example.com'])(
    'refuses to send credentials to %s',
    (baseUrl) => {
      expect(
        () => new IolAccountClient({ ...credentials, baseUrl }, stubIol().fetch),
      ).toThrow(IolAccountError);
    },
  );
});
