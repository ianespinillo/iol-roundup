import type { RawReply } from '../iol-account/iol-account-client.js';
import type { IolAccountClient } from '../iol-account/iol-account-client.js';
import type { InstrumentQuote } from '../market/quote-provider.js';
import type { WorkingOrder } from './broker.js';
import { IolDemoBroker } from './iol-demo-broker.js';

const order = {
  id: '0b6f3b1e-2c1a-4b0e-9d8f-6a5e4d3c2b1a',
  symbol: 'MCD',
  market: 'bCBA',
  quantity: 5,
  limitPriceCents: 10_050n,
};

const quote: InstrumentQuote = {
  symbol: 'MCD',
  market: 'bCBA',
  instrumentType: 'CEDEAR',
  lastCents: 10_000n,
  bidCents: 10_000n,
  askCents: 10_000n,
  asOf: '2026-12-11T20:00:00.000Z',
};

const working = (
  orderId: string,
  overrides: Partial<WorkingOrder> = {},
): WorkingOrder => ({
  ...order,
  iolOrderNumber: /^\d+$/.test(orderId) ? BigInt(orderId) : null,
  rawResponse: { placement: { orderId, instrumentType: 'CEDEAR' } },
  ...overrides,
});

function fakeClient() {
  return {
    placeOrder: vi.fn(
      async (
        _body: unknown,
        _key: string,
      ): Promise<RawReply> => ({
        status: 201,
        body: {
          data: { successful_purchase: true, order_id: '12345', messages: [] },
          error: null,
        },
      }),
    ),
    operations: vi.fn(async () => []),
  };
}

const asClient = (fake: ReturnType<typeof fakeClient>) =>
  fake as unknown as IolAccountClient;

describe('IOL demo broker: sending', () => {
  it('places a limit buy on the new API with the order id as key', async () => {
    const fake = fakeClient();
    const broker = new IolDemoBroker(asClient(fake), { maxOrderCents: 10_000_000n });

    const placement = await broker.place(order, quote);

    expect(placement).toMatchObject({ outcome: 'accepted', orderNumber: 12345n });
    expect(fake.placeOrder).toHaveBeenCalledTimes(1);
    const [body, key] = fake.placeOrder.mock.calls[0]!;
    expect(key).toBe(order.id);
    expect(body).toMatchObject({
      symbol: 'MCD',
      market_id: 'BCBA',
      side: 'buy',
      order_type: 'limit',
      quantity: 5,
      limit_price: 100.5,
      settlement_term: 'T1',
    });
    expect((body as { due_date: string }).due_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it.each([400, 401, 403, 404, 422, 429])(
    'does not send again after HTTP %d',
    async (status) => {
      const fake = fakeClient();
      fake.placeOrder.mockResolvedValue({ status, body: { error: { message: 'no' } } } as never);
      const broker = new IolDemoBroker(asClient(fake), { maxOrderCents: 10_000_000n });

      await expect(broker.place(order, quote)).resolves.toMatchObject({ outcome: 'failed' });
      expect(fake.placeOrder).toHaveBeenCalledTimes(1);
    },
  );

  it('does not know what happened after a timeout or a 5xx', async () => {
    const fake = fakeClient();
    fake.placeOrder.mockRejectedValue(new Error('timeout'));
    const broker = new IolDemoBroker(asClient(fake), { maxOrderCents: 10_000_000n });
    await expect(broker.place(order, quote)).resolves.toMatchObject({ outcome: 'unknown' });

    const serverError = fakeClient();
    serverError.placeOrder.mockResolvedValue({ status: 500, body: null } as never);
    const other = new IolDemoBroker(asClient(serverError), { maxOrderCents: 10_000_000n });
    await expect(other.place(order, quote)).resolves.toMatchObject({ outcome: 'unknown' });
  });

  it('sends nothing above the ceiling or for a fund', async () => {
    const fake = fakeClient();
    const broker = new IolDemoBroker(asClient(fake), { maxOrderCents: 50_249n });

    await expect(broker.place(order, quote)).resolves.toMatchObject({ outcome: 'failed' });
    await expect(
      broker.place(order, { ...quote, instrumentType: 'FCI' }),
    ).resolves.toMatchObject({ outcome: 'failed' });
    expect(fake.placeOrder).not.toHaveBeenCalled();
  });
});

describe('IOL demo broker: following the order', () => {
  it('maps an executed operation to a fill in cents', async () => {
    const fake = fakeClient();
    fake.operations.mockResolvedValue([
      {
        order_id: '12345',
        status: 'completed',
        symbol: 'MCD',
        executed: { qty: 5, price: 100.5, amount: 502.5 },
      },
    ] as never);
    const broker = new IolDemoBroker(asClient(fake), { maxOrderCents: 10_000_000n });

    const report = await broker.status(working('12345'));

    expect(report).toMatchObject({
      status: 'FILLED',
      filledQuantity: 5,
      avgPriceCents: 10_050n,
      feesCents: 252n,
    });
  });

  it('keeps working while the operation is not listed yet', async () => {
    const broker = new IolDemoBroker(asClient(fakeClient()), {
      maxOrderCents: 10_000_000n,
    });

    await expect(broker.status(working('999'))).resolves.toMatchObject({
      status: 'WORKING',
      filledQuantity: 0,
    });
  });

  it('maps pending and cancelled states', async () => {
    const fake = fakeClient();
    const broker = new IolDemoBroker(asClient(fake), { maxOrderCents: 10_000_000n });

    fake.operations.mockResolvedValue([
      { order_id: '12345', status: 'pending', symbol: 'MCD', executed: { qty: 0 } },
    ] as never);
    await expect(broker.status(working('12345'))).resolves.toMatchObject({
      status: 'WORKING',
    });

    fake.operations.mockResolvedValue([
      { order_id: '12345', status: 'pending', symbol: 'MCD', executed: { qty: 2, price: 100.5 } },
    ] as never);
    await expect(broker.status(working('12345'))).resolves.toMatchObject({
      status: 'PARTIAL',
      filledQuantity: 2,
    });

    fake.operations.mockResolvedValue([
      { order_id: '12345', status: 'cancelled', symbol: 'MCD', executed: { qty: 0 } },
    ] as never);
    await expect(broker.status(working('12345'))).resolves.toMatchObject({
      status: 'CANCELLED',
    });

    fake.operations.mockResolvedValue([
      { order_id: '12345', status: 'rejected', symbol: 'MCD', executed: { qty: 0 } },
    ] as never);
    await expect(broker.status(working('12345'))).resolves.toMatchObject({
      status: 'REJECTED',
    });
  });
});
