import { IolAccountClient } from './iol-account-client.js';

const credentials = {
  baseUrl: 'https://api.iolinversiones.com',
  username: 'test-only-user',
  password: 'test-only-password',
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status });

const screenerItem = {
  instrument: { symbol: 'GGAL', name: 'Grupo Galicia', market: 'BCBA', currency: 'ARS' },
  quotes: { last: 5990, change_percent: 1.5, volume: 1000 },
  book: { bid: { price: 5980, size: 10 }, ask: { price: 5995, size: 12 } },
};

function stubIol() {
  const calls: {
    method: string;
    path: string;
    body: string;
    idempotency?: string;
    auth?: string;
  }[] = [];
  let tokens = 0;
  let order401 = false;
  const impl = vi.fn(async (input: URL | string, init: RequestInit = {}) => {
    const url = new URL(input);
    const headers = (init.headers ?? {}) as Record<string, string>;
    const method = init.method ?? 'GET';
    const body = (init.body as string | undefined) ?? '';
    calls.push({
      method,
      path: url.pathname,
      body,
      idempotency: headers['X-Idempotency-Key'],
      auth: headers.authorization,
    });
    if (url.pathname === '/auth/token') {
      return json(200, {
        data: { access_token: `t${(tokens += 1)}`, refresh_token: 'r', expires_in: 1200 },
        error: null,
      });
    }
    if (url.pathname === '/broker/assets/types') {
      return json(200, { data: [{ id: 'acciones', name: 'Acciones' }], error: null });
    }
    if (url.pathname === '/broker/assets/panels') {
      return json(200, { data: [{ id: 'panel', name: 'Todos' }], error: null });
    }
    if (url.pathname === '/broker/market-data/screener') {
      return json(200, { data: [screenerItem], error: null });
    }
    if (url.pathname === '/broker/assets/GGAL') {
      return json(200, {
        data: {
          symbol: 'GGAL',
          name: 'Grupo Galicia',
          asset_type: 'Acciones',
          country: 'AR',
          market: 'BCBA',
          currency: 'ARS',
          default_settlement_term: 'T1',
          trading_info: { lot_size: 1, minimum_quantity: 1, minimum_investment: 1 },
        },
        error: null,
      });
    }
    if (url.pathname === '/broker/market-data/GGAL/quote') {
      return json(200, {
        data: {
          symbol: 'GGAL',
          market: 'BCBA',
          currency: 'ARS',
          prices: { current: 5990 },
          lot_size: 1,
          last_updated: '2026-12-12T15:00:00Z',
          maturity_date: null,
        },
        error: null,
      });
    }
    if (url.pathname === '/broker/orders/estimate') {
      return json(200, {
        data: {
          amount: { currency: 'ARS', value: 5990 },
          commission: { currency: 'ARS', value: 29.95 },
          regulatory_fees: {
            vat: { currency: 'ARS', value: 6.29 },
            market_fee: { currency: 'ARS', value: 0.5 },
          },
        },
        error: null,
      });
    }
    if (url.pathname === '/broker/orders') {
      if (order401) {
        order401 = false;
        return json(401, { data: null, error: { message: 'expired' } });
      }
      return json(201, {
        data: { successful_purchase: true, order_id: '123', messages: [] },
        error: null,
      });
    }
    if (url.pathname === '/broker/orders/123') {
      return json(200, { data: null, error: null });
    }
    return json(404, { data: null, error: { message: 'not found' } });
  });
  return {
    calls,
    fetch: impl as unknown as typeof fetch,
    expireOrderToken: () => {
      order401 = true;
    },
  };
}

describe('IOL trading client', () => {
  it('lists types, panels and screener rows', async () => {
    const iol = stubIol();
    const client = new IolAccountClient(credentials, iol.fetch);

    const types = await client.assetTypes('AR');
    const panels = await client.panels('AR', 'acciones');
    const rows = await client.screener('AR', 'acciones', 'panel', 'T0');

    expect(types).toEqual([{ id: 'acciones', name: 'Acciones' }]);
    expect(panels).toEqual([{ id: 'panel', name: 'Todos' }]);
    expect(rows[0]?.instrument?.symbol).toBe('GGAL');
    expect(iol.calls.map((call) => call.path)).toContain('/broker/market-data/screener');
  });

  it('reads one asset and its quote', async () => {
    const iol = stubIol();
    const client = new IolAccountClient(credentials, iol.fetch);

    const asset = await client.asset('GGAL', 'BCBA');
    const quote = await client.quote('GGAL', 'BCBA', 'T0');

    expect(asset).toMatchObject({ symbol: 'GGAL', currency: 'ARS', default_settlement_term: 'T1' });
    expect(quote).toMatchObject({ symbol: 'GGAL', prices: { current: 5990 } });
    expect(iol.calls.map((call) => call.path)).toContain('/broker/assets/GGAL');
    expect(iol.calls.map((call) => call.path)).toContain(
      '/broker/market-data/GGAL/quote',
    );
  });

  it('posts the estimate and the order with its idempotency key', async () => {
    const iol = stubIol();
    const client = new IolAccountClient(credentials, iol.fetch);
    const body = {
      symbol: 'GGAL',
      market_id: 'BCBA',
      side: 'buy',
      order_type: 'limit',
      quantity: 1,
      limit_price: 59.9,
      due_date: '2026-12-12',
      settlement_term: 'T1',
    };

    const estimate = await client.estimate(body);
    const reply = await client.placeOrder(body, '00000000-0000-4000-8000-000000000000');

    expect(estimate.amount).toMatchObject({ currency: 'ARS', value: 5990 });
    expect(reply.status).toBe(201);
    const order = iol.calls.find(
      (call) => call.method === 'POST' && call.path === '/broker/orders',
    );
    expect(order?.idempotency).toBe('00000000-0000-4000-8000-000000000000');
    expect(JSON.parse(order!.body)).toMatchObject({ symbol: 'GGAL', side: 'buy' });
  });

  it('never sends an order more than once per call', async () => {
    const iol = stubIol();
    const client = new IolAccountClient(credentials, iol.fetch);

    await client.placeOrder({}, '00000000-0000-4000-8000-000000000000');

    expect(
      iol.calls.filter((call) => call.method === 'POST' && call.path === '/broker/orders'),
    ).toHaveLength(1);
  });

  it('retries a 401 with the same idempotency key', async () => {
    const iol = stubIol();
    const client = new IolAccountClient(credentials, iol.fetch);
    await client.assetTypes('AR');
    iol.expireOrderToken();

    const reply = await client.placeOrder({}, '00000000-0000-4000-8000-000000000000');

    expect(reply.status).toBe(201);
    const orders = iol.calls.filter(
      (call) => call.method === 'POST' && call.path === '/broker/orders',
    );
    expect(orders).toHaveLength(2);
    expect(orders.every((call) => call.idempotency === '00000000-0000-4000-8000-000000000000')).toBe(
      true,
    );
  });

  it('cancels with a DELETE', async () => {
    const iol = stubIol();
    const client = new IolAccountClient(credentials, iol.fetch);

    const reply = await client.cancelOrder('123');

    expect(reply.status).toBe(200);
    expect(iol.calls.at(-1)).toMatchObject({
      method: 'DELETE',
      path: '/broker/orders/123',
    });
  });
});
