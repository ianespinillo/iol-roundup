import { iolCredentials, json, operation, stubIol } from '../../test/support/iol.js';
import { IolClient } from '../iol/iol-client.js';
import type { InstrumentQuote } from '../market/quote-provider.js';
import { IolBroker } from './iol-broker.js';

const quote: InstrumentQuote = {
  symbol: 'MCD',
  market: 'bCBA',
  instrumentType: 'CEDEAR',
  lastCents: 10_000n,
  bidCents: 10_000n,
  askCents: 10_000n,
  asOf: '2026-12-11T20:00:00.000Z',
};
const order = { symbol: 'MCD', market: 'bCBA', quantity: 5, limitPriceCents: 10_050n };
const working = {
  ...order,
  iolOrderNumber: 123n,
  rawResponse: { placement: { instrumentType: 'CEDEAR' } },
};

function setUp(maxOrderCents = 10_000_000n) {
  const iol = stubIol();
  const broker = new IolBroker(
    new IolClient(iolCredentials, iol.fetch),
    { maxOrderCents },
    iol.fetch,
    // 2026-12-14 02:00 UTC is still the 13th in Argentina.
    () => Date.parse('2026-12-14T02:00:00Z'),
  );
  return { iol, broker };
}

describe('IOL broker: sending', () => {
  it('posts the documented buy request and keeps the order number', async () => {
    const { iol, broker } = setUp();

    const placement = await broker.place(order, quote);

    expect(placement).toMatchObject({ outcome: 'accepted', orderNumber: 123n });
    expect(iol.sent()).toHaveLength(1);
    expect(iol.sent()[0]!.path).toBe('/api/v2/operar/Comprar');
    expect(JSON.parse(iol.sent()[0]!.body)).toEqual({
      mercado: 'bCBA',
      simbolo: 'MCD',
      cantidad: 5,
      precio: 100.5,
      plazo: 't1',
      validez: '2026-12-13T17:00:00',
      tipoOrden: 'precioLimite',
    });
    expect(placement.raw).toMatchObject({ httpStatus: 200, response: { numeroOperacion: 123 } });
  });

  it.each([
    ['a network error', () => Promise.reject(new TypeError('fetch failed'))],
    ['a timeout', () => Promise.reject(new DOMException('timed out', 'TimeoutError'))],
    ['a server error', () => json(500, {})],
    ['an unparsable body', () => new Response('<html>', { status: 200 })],
    ['ok false', () => json(200, { ok: false, messages: [{ title: 'x' }] })],
    ['ok without a number', () => json(200, { ok: true, messages: [] })],
  ])('does not know what happened after %s', async (_name, reply) => {
    const { iol, broker } = setUp();
    iol.replies.order = reply;

    await expect(broker.place(order, quote)).resolves.toMatchObject({ outcome: 'unknown' });
    expect(iol.sent()).toHaveLength(1);
  });

  it.each([400, 401, 403])('knows HTTP %d placed nothing, and does not send again', async (status) => {
    const { iol, broker } = setUp();
    iol.replies.order = () => json(status, { message: 'no' });

    await expect(broker.place(order, quote)).resolves.toMatchObject({ outcome: 'failed' });
    expect(iol.sent()).toHaveLength(1);
  });

  it('sends nothing above the ceiling', async () => {
    const { iol, broker } = setUp(50_249n);

    await expect(broker.place(order, quote)).resolves.toMatchObject({ outcome: 'failed' });
    expect(iol.calls).toHaveLength(0);
  });

  it('sends up to the ceiling', async () => {
    const { broker } = setUp(50_250n);

    await expect(broker.place(order, quote)).resolves.toMatchObject({ outcome: 'accepted' });
  });

  it('does not subscribe funds', async () => {
    const { iol, broker } = setUp();

    await expect(
      broker.place(order, { ...quote, instrumentType: 'FCI' }),
    ).resolves.toMatchObject({ outcome: 'failed' });
    expect(iol.calls).toHaveLength(0);
  });

  it('knows nothing was sent when the login fails', async () => {
    const { iol, broker } = setUp();
    iol.replies.token = () => json(503, {});

    await expect(broker.place(order, quote)).resolves.toMatchObject({ outcome: 'rejected' });
    expect(iol.sent()).toHaveLength(0);
  });

  it('keeps credentials and tokens out of what it returns', async () => {
    const { iol, broker } = setUp();
    iol.replies.order = () =>
      new Response('echo secret-token secret-refresh test-only-password', { status: 500 });

    const { raw } = await broker.place(order, quote);

    expect(JSON.stringify(raw)).not.toMatch(/secret-|test-only/);
  });
});

describe('IOL broker: following an order', () => {
  const report = async (body: unknown) => {
    const { iol, broker } = setUp();
    iol.replies.status = () => json(200, body);
    return broker.status(working);
  };

  it('reports a finished order with its fills and fees', async () => {
    const { iol, broker } = setUp();
    iol.replies.status = () =>
      json(200, operation('terminada', [[3, 100], [2, 100.5]], { arancelesARS: 3.5 }));

    await expect(broker.status(working)).resolves.toMatchObject({
      status: 'FILLED',
      filledQuantity: 5,
      avgPriceCents: 10_020n,
      feesCents: 350n,
    });
    expect(iol.calls.at(-1)).toMatchObject({ method: 'GET', path: '/api/v2/operaciones/123' });
  });

  it('adds up the itemised fees, and estimates them when there are none', async () => {
    const aranceles = [{ neto: 2, iva: 0.42, moneda: 'peso_Argentino' }];

    expect(await report(operation('terminada', [[5, 100]], { aranceles }))).toMatchObject({
      feesCents: 242n,
    });
    expect(await report(operation('terminada', [[5, 100]]))).toMatchObject({ feesCents: 250n });
  });

  it.each(['iniciada', 'en_Proceso', 'pendiente_Cancelacion', 'en_Modificacion'])(
    'keeps following an order that is %s',
    async (state) => {
      expect(await report(operation(state))).toMatchObject({ status: 'WORKING', filledQuantity: 0 });
    },
  );

  it('reports a partial fill while the order works', async () => {
    expect(await report(operation('parcialmente_Terminada', [[2, 100]]))).toMatchObject({
      status: 'PARTIAL',
      filledQuantity: 2,
    });
  });

  it.each(['cancelada', 'cancelada_Por_Vencimiento_Validez'])(
    'reports what an order that is %s bought',
    async (state) => {
      expect(await report(operation(state, [[2, 100]]))).toMatchObject({
        status: 'CANCELLED',
        filledQuantity: 2,
      });
      expect(await report(operation(state))).toMatchObject({
        status: 'CANCELLED',
        filledQuantity: 0,
      });
    },
  );

  it.each([
    ['an unknown state', operation('algo_Nuevo')],
    ['finished without fills', operation('terminada')],
    ['another order', operation('terminada', [[5, 100]], { numero: 9 })],
    ['another symbol', operation('terminada', [[5, 100]], { simbolo: 'KO' })],
    ['more units than ordered', operation('terminada', [[6, 100]])],
  ])('refuses %s', async (_name, body) => {
    await expect(report(body)).rejects.toThrow();
  });

  it('cannot follow an order without a number', async () => {
    const { broker } = setUp();

    await expect(broker.status({ ...working, iolOrderNumber: null })).rejects.toThrow();
  });
});
