import { IolClient, IolError } from './iol-client.js';

const credentials = {
  baseUrl: 'https://api.invertironline.com',
  username: 'test-only-user',
  password: 'test-only-password',
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status });

const tokenBody = (access: string) => ({
  access_token: access,
  refresh_token: `refresh-${access}`,
  expires_in: 1200,
});

const quoteBody = {
  ultimoPrecio: 20740.5,
  fechaHora: '2026-12-11T17:00:00',
  puntas: [{ precioCompra: 20700, precioVenta: 20750.25 }],
  descripcionTitulo: 'SPDR S&P 500',
};

/** A scripted IOL: tokens are numbered in the order they are requested. */
function stubIol(quote: (call: number) => Response = () => json(200, quoteBody)) {
  const calls: { method: string; path: string; body: string; auth?: string }[] = [];
  let tokens = 0;
  let quotes = 0;
  let refreshFails = false;
  const fetch = vi.fn(async (input: URL | string, init: RequestInit = {}) => {
    const url = new URL(input);
    const headers = (init.headers ?? {}) as Record<string, string>;
    const body = (init.body as string | undefined) ?? '';
    calls.push({
      method: init.method ?? 'GET',
      path: url.pathname,
      body,
      auth: headers.authorization,
    });
    if (url.pathname !== '/token') return quote((quotes += 1));
    if (refreshFails && body.includes('grant_type=refresh_token')) {
      return json(400, { error: 'invalid_grant' });
    }
    return json(200, tokenBody(`t${(tokens += 1)}`));
  });
  return {
    calls,
    fetch: fetch as unknown as typeof globalThis.fetch,
    failRefresh: () => {
      refreshFails = true;
    },
  };
}

describe('IOL read-only client', () => {
  it('logs in with the password grant and reads a quote in cents', async () => {
    const iol = stubIol();
    const client = new IolClient(credentials, iol.fetch);

    const quote = await client.quote('bCBA', 'SPY');

    expect(quote).toEqual({
      lastCents: 2_074_050n,
      bidCents: 2_070_000n,
      askCents: 2_075_025n,
      asOf: '2026-12-11T20:00:00.000Z',
      description: 'SPDR S&P 500',
    });
    expect(iol.calls[0]).toMatchObject({ method: 'POST', path: '/token' });
    expect(Object.fromEntries(new URLSearchParams(iol.calls[0]!.body))).toEqual({
      grant_type: 'password',
      username: 'test-only-user',
      password: 'test-only-password',
    });
    expect(iol.calls[1]).toMatchObject({
      method: 'GET',
      path: '/api/v2/bCBA/Titulos/SPY/Cotizacion',
      auth: 'Bearer t1',
    });
  });

  it('has no bid or ask when the market is closed', async () => {
    const iol = stubIol(() => json(200, { ...quoteBody, puntas: [] }));

    const quote = await new IolClient(credentials, iol.fetch).quote('bCBA', 'SPY');

    expect(quote).toMatchObject({ bidCents: null, askCents: null });
  });

  it('reuses the token, then refreshes it before it expires', async () => {
    let now = 0;
    const iol = stubIol();
    const client = new IolClient(credentials, iol.fetch, () => now);

    await client.quote('bCBA', 'SPY');
    now = 1_000_000;
    await client.quote('bCBA', 'SPY');
    expect(iol.calls.filter((call) => call.path === '/token')).toHaveLength(1);

    now = 1_150_000;
    await client.quote('bCBA', 'SPY');

    expect(iol.calls.at(-2)!.body).toContain('grant_type=refresh_token');
    expect(iol.calls.at(-1)!.auth).toBe('Bearer t2');
  });

  it('logs in again when the refresh is refused', async () => {
    let now = 0;
    const iol = stubIol();
    const client = new IolClient(credentials, iol.fetch, () => now);
    await client.quote('bCBA', 'SPY');
    iol.failRefresh();
    now = 2_000_000;

    await client.quote('bCBA', 'SPY');

    expect(iol.calls.at(-2)!.body).toContain('grant_type=password');
  });

  it('asks for one token when calls arrive together', async () => {
    const iol = stubIol();
    const client = new IolClient(credentials, iol.fetch);

    await Promise.all([client.quote('bCBA', 'SPY'), client.quote('bCBA', 'KO')]);

    expect(iol.calls.filter((call) => call.path === '/token')).toHaveLength(1);
  });

  it('retries once with a new token after a 401', async () => {
    const iol = stubIol((call) =>
      call === 1 ? json(401, {}) : json(200, quoteBody),
    );

    const quote = await new IolClient(credentials, iol.fetch).quote('bCBA', 'SPY');

    expect(quote).not.toBeNull();
    expect(iol.calls.at(-1)!.auth).toBe('Bearer t2');
  });

  it('answers null for an unknown symbol', async () => {
    const iol = stubIol(() => json(404, {}));

    await expect(
      new IolClient(credentials, iol.fetch).quote('bCBA', 'NOPE'),
    ).resolves.toBeNull();
  });

  it('fails without printing the credentials', async () => {
    const iol = stubIol(() => json(500, {}));

    const error = await new IolClient(credentials, iol.fetch)
      .quote('bCBA', 'SPY')
      .catch((reason: Error) => reason);

    expect(error).toBeInstanceOf(IolError);
    expect((error as Error).message).not.toContain('test-only');
  });

  it('only ever posts to the token endpoint', async () => {
    const iol = stubIol();
    const client = new IolClient(credentials, iol.fetch);
    await client.quote('bCBA', 'SPY');

    for (const call of iol.calls) {
      if (call.method !== 'GET') expect(call.path).toBe('/token');
    }
  });

  it.each(['http://api.invertironline.com', 'https://example.com'])(
    'refuses to send credentials to %s',
    (baseUrl) => {
      expect(() => new IolClient({ ...credentials, baseUrl }, stubIol().fetch)).toThrow(
        /invertironline/,
      );
    },
  );
});
