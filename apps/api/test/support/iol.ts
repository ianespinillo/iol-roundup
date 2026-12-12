/* A scripted IOL for the order tests. Nothing here reaches the network. */

export const iolCredentials = {
  baseUrl: 'https://api.invertironline.com',
  username: 'test-only-user',
  password: 'test-only-password',
};

export const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status });

type Reply = () => Response | Promise<Response>;

/** An operation as `GET /api/v2/operaciones/{numero}` documents it. */
export const operation = (
  estadoActual: string,
  fills: [quantity: number, price: number][] = [],
  extra: object = {},
) => ({
  numero: 123,
  simbolo: 'MCD',
  estadoActual,
  operaciones: fills.map(([cantidad, precio]) => ({ cantidad, precio })),
  ...extra,
});

export function stubIol() {
  const calls: { method: string; path: string; body: string }[] = [];
  const replies: { order: Reply; status: Reply; token: Reply } = {
    token: () =>
      json(200, { access_token: 'secret-token', refresh_token: 'secret-refresh', expires_in: 1200 }),
    order: () => json(200, { ok: true, numeroOperacion: 123 }),
    status: () => json(200, operation('terminada', [[5, 100]], { arancelesARS: 3 })),
  };
  const fetch = (async (input: URL | string, init: RequestInit = {}) => {
    const { pathname } = new URL(input);
    const method = init.method ?? 'GET';
    calls.push({ method, path: pathname, body: (init.body as string | undefined) ?? '' });
    if (pathname === '/token') return replies.token();
    return method === 'POST' ? replies.order() : replies.status();
  }) as typeof globalThis.fetch;
  return {
    calls,
    replies,
    fetch,
    sent: () => calls.filter((call) => call.method === 'POST' && call.path !== '/token'),
  };
}
