import { IolClient, IolError } from './iol-client.js';
import { IolQuoteProvider } from './iol-quote.provider.js';

const credentials = {
  baseUrl: 'https://api.invertironline.com',
  username: 'test-only-user',
  password: 'test-only-password',
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status });

const title = (simbolo: string, extra: object = {}) => ({
  simbolo,
  descripcion: `${simbolo} name`,
  ultimoPrecio: 100.5,
  moneda: '1',
  puntas: { precioCompra: 100, precioVenta: 101 },
  fecha: '2026-12-11T17:00:00',
  ...extra,
});

const lists: Record<string, unknown> = {
  '/api/v2/Cotizaciones/acciones/argentina/Todos': {
    titulos: [title('GGAL'), title('NOTRADE', { ultimoPrecio: 0, puntas: null })],
  },
  '/api/v2/Cotizaciones/cedears/argentina/Todos': {
    titulos: [title('SPY'), title('SPYD', { moneda: '2' }), title('BAD SYMBOL')],
  },
  '/api/v2/Titulos/FCI': [
    {
      simbolo: 'IOLCAMA',
      descripcion: 'IOL Cash Management',
      ultimoOperado: 12.3456,
      moneda: 'peso_Argentino',
    },
    { simbolo: 'IOLDOLD', descripcion: 'Dollar fund', ultimoOperado: 1, moneda: 'dolar_Estadounidense' },
  ],
};

function stubIol() {
  const paths: string[] = [];
  const failing = new Set<string>();
  const fetch = vi.fn(async (input: URL | string) => {
    const { pathname } = new URL(input);
    paths.push(pathname);
    if (pathname === '/token') {
      return json(200, { access_token: 'a', refresh_token: 'r', expires_in: 1200 });
    }
    if (failing.has(pathname)) return json(500, {});
    if (pathname in lists) return json(200, lists[pathname]);
    return json(200, { ultimoPrecio: 200, puntas: [] });
  });
  return { paths, failing, fetch: fetch as unknown as typeof globalThis.fetch };
}

function setUp() {
  const iol = stubIol();
  let now = 0;
  const provider = new IolQuoteProvider(
    new IolClient(credentials, iol.fetch),
    () => now,
  );
  return { iol, provider, at: (value: number) => (now = value) };
}

const listCalls = (paths: string[]) => paths.filter((path) => path in lists);

describe('IOL instrument list', () => {
  it('lists the peso instruments of every panel with the type of its list', async () => {
    const { provider } = setUp();

    expect(await provider.list()).toEqual(
      [
        ['GGAL', 'GGAL name', 'ACCION'],
        ['IOLCAMA', 'IOL Cash Management', 'FCI'],
        ['NOTRADE', 'NOTRADE name', 'ACCION'],
        ['SPY', 'SPY name', 'CEDEAR'],
      ].map(([symbol, description, instrumentType]) => ({
        symbol,
        description,
        instrumentType,
        market: 'bCBA',
      })),
    );
  });

  it('asks IOL for the lists once while they are fresh', async () => {
    const { iol, provider, at } = setUp();

    await Promise.all([provider.list(), provider.list()]);
    at(299_999);
    await provider.list();
    expect(listCalls(iol.paths)).toHaveLength(3);

    at(300_000);
    await provider.list();
    expect(listCalls(iol.paths)).toHaveLength(6);
  });

  it('keeps the last list of a panel that stops answering', async () => {
    const { iol, provider, at } = setUp();
    await provider.list();
    iol.failing.add('/api/v2/Titulos/FCI');
    at(300_000);

    expect((await provider.list()).map((item) => item.symbol)).toContain('IOLCAMA');
  });

  it('serves the panels that answer, and cannot deny a symbol while one is missing', async () => {
    const { iol, provider } = setUp();
    iol.failing.add('/api/v2/Titulos/FCI');

    expect(await provider.find('SPY', 'bCBA')).toMatchObject({ instrumentType: 'CEDEAR' });
    await expect(provider.find('IOLCAMA', 'bCBA')).rejects.toBeInstanceOf(IolError);
  });

  it('fails when no panel answers', async () => {
    const { iol, provider } = setUp();
    for (const path of Object.keys(lists)) iol.failing.add(path);

    await expect(provider.list()).rejects.toBeInstanceOf(IolError);
  });

  it('knows a listed instrument that has not traded, and no unlisted one', async () => {
    const { provider } = setUp();

    expect(await provider.find('NOTRADE', 'bCBA')).toMatchObject({ symbol: 'NOTRADE' });
    expect(await provider.quote('NOTRADE', 'bCBA')).toMatchObject({ lastCents: 20_000n });
    expect(await provider.find('SPYD', 'bCBA')).toBeNull();
    expect(await provider.quote('SPYD', 'bCBA')).toBeNull();
    expect(await provider.find('SPY', 'nYSE')).toBeNull();
  });

  it('quotes a fund from the list, without asking for a title quote', async () => {
    const { iol, provider } = setUp();

    expect(await provider.quote('IOLCAMA', 'bCBA')).toMatchObject({
      instrumentType: 'FCI',
      lastCents: 1235n,
      askCents: null,
    });
    expect(iol.paths.some((path) => path.endsWith('/Cotizacion'))).toBe(false);
  });

  it('quotes a title live with the type of its list', async () => {
    const { iol, provider } = setUp();

    expect(await provider.quote('GGAL', 'bCBA')).toMatchObject({
      instrumentType: 'ACCION',
      lastCents: 20_000n,
    });
    expect(iol.paths).toContain('/api/v2/bCBA/Titulos/GGAL/Cotizacion');
  });

  it('searches the list by ticker or name', async () => {
    const { provider } = setUp();

    expect((await provider.search('cash')).map((item) => item.symbol)).toEqual(['IOLCAMA']);
  });
});
