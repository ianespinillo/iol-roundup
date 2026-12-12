import { randomUUID } from 'node:crypto';
import type { TradingOrderInput } from '@iol-roundup/shared';
import type { AppConfig } from '../config/config.js';
import type { IolAccountClient } from '../iol-account/iol-account-client.js';
import { ManualTradingService } from './manual-trading.service.js';

const appConfig = (overrides: Record<string, unknown> = {}) =>
  ({
    executionMode: 'iol-sim',
    sendOrders: true,
    maxOrderCents: 1_000_000n,
    ...overrides,
  }) as unknown as AppConfig;

const input: TradingOrderInput = {
  symbol: 'AAPL',
  market: 'BCBA',
  side: 'buy',
  orderType: 'limit',
  quantity: 1,
  limitPriceCents: 599_000n,
  settlementTerm: 'T1',
};

function fakeClient() {
  return {
    asset: vi.fn(async () => ({ asset_type: 'CEDEAR', currency: 'ARS' })),
    placeOrder: vi.fn(async () => ({
      status: 201,
      body: {
        data: { successful_purchase: true, order_id: 'abc', messages: [{ message: 'ok' }] },
      },
    })),
    cancelOrder: vi.fn(async () => ({ status: 200, body: { data: null } })),
    operations: vi.fn(async () => [] as unknown[]),
    estimate: vi.fn(async () => ({ amount: { currency: 'ARS', value: 5990 } })),
  };
}

const asClient = (fake: ReturnType<typeof fakeClient>) =>
  fake as unknown as IolAccountClient;

const rejection = async (promise: Promise<unknown>) =>
  promise.then(
    () => null,
    (reason: unknown) => reason as { getStatus(): number; getResponse(): unknown },
  );

describe('manual trading service', () => {
  it('is enabled only with both switches and credentials', () => {
    const client = asClient(fakeClient());
    expect(new ManualTradingService(appConfig(), client).config().enabled).toBe(true);
    expect(
      new ManualTradingService(appConfig({ executionMode: 'paper' }), client).config(),
    ).toMatchObject({ enabled: false, reason: 'EXECUTION_MODE is paper' });
    expect(
      new ManualTradingService(appConfig({ sendOrders: false }), client).config(),
    ).toMatchObject({ enabled: false, reason: 'IOL_SEND_ORDERS is not true' });
    expect(new ManualTradingService(appConfig(), null).config()).toMatchObject({
      enabled: false,
      reason: 'IOL credentials are not configured',
    });
  });

  it('refuses to place an order while disabled', async () => {
    const service = new ManualTradingService(appConfig({ executionMode: 'paper' }), asClient(fakeClient()));

    const error = await rejection(service.place(input, randomUUID()));

    expect(error?.getStatus()).toBe(409);
    expect(error?.getResponse()).toMatchObject({ code: 'TRADING_DISABLED' });
  });

  it('rejects a non-UUID idempotency key', async () => {
    const service = new ManualTradingService(appConfig(), asClient(fakeClient()));

    const error = await rejection(service.place(input, 'not-a-uuid'));

    expect(error?.getStatus()).toBe(400);
    expect(error?.getResponse()).toMatchObject({ code: 'INVALID_IDEMPOTENCY_KEY' });
  });

  it('never sends an order above the per-order ceiling', async () => {
    const fake = fakeClient();
    const service = new ManualTradingService(appConfig(), asClient(fake));

    const error = await rejection(
      service.place({ ...input, limitPriceCents: 2_000_000n }, randomUUID()),
    );

    expect(error?.getStatus()).toBe(400);
    expect(error?.getResponse()).toMatchObject({ code: 'ORDER_ABOVE_LIMIT' });
    expect(fake.placeOrder).not.toHaveBeenCalled();
  });

  it('refuses stocks without a CEDEAR and dollar assets', async () => {
    const fake = fakeClient();
    fake.asset.mockResolvedValue({ asset_type: 'stock', currency: 'USD' } as never);
    const service = new ManualTradingService(appConfig(), asClient(fake));

    const error = await rejection(service.place(input, randomUUID()));

    expect(error?.getStatus()).toBe(400);
    expect(error?.getResponse()).toMatchObject({ code: 'ONLY_CEDEARS' });
    expect(fake.placeOrder).not.toHaveBeenCalled();
  });

  it('sends one order and reports it as accepted', async () => {
    const fake = fakeClient();
    const service = new ManualTradingService(appConfig(), asClient(fake));

    const result = await service.place(input, randomUUID());

    expect(result).toEqual({ outcome: 'accepted', orderId: 'abc', message: 'ok' });
    expect(fake.placeOrder).toHaveBeenCalledTimes(1);
  });

  it('reports a refusal as failed and a 5xx as unknown', async () => {
    const refused = fakeClient();
    refused.placeOrder.mockResolvedValue({
      status: 422,
      body: { data: null, error: { message: 'not enough balance' } },
    } as never);
    const accepted = new ManualTradingService(appConfig(), asClient(refused));
    await expect(accepted.place(input, randomUUID())).resolves.toMatchObject({
      outcome: 'failed',
      message: 'not enough balance',
    });

    const broken = fakeClient();
    broken.placeOrder.mockResolvedValue({ status: 500, body: null } as never);
    const service = new ManualTradingService(appConfig(), asClient(broken));
    await expect(service.place(input, randomUUID())).resolves.toMatchObject({
      outcome: 'unknown',
      orderId: null,
    });
  });

  it('does not retry when the client throws', async () => {
    const fake = fakeClient();
    fake.placeOrder.mockRejectedValue(new Error('timeout'));
    const service = new ManualTradingService(appConfig(), asClient(fake));

    const result = await service.place(input, randomUUID());

    expect(result.outcome).toBe('unknown');
    expect(fake.placeOrder).toHaveBeenCalledTimes(1);
  });

  it('uses the estimate when a market order needs a price', async () => {
    const fake = fakeClient();
    const service = new ManualTradingService(appConfig(), asClient(fake));

    await service.place(
      { ...input, orderType: 'market', limitPriceCents: undefined },
      randomUUID(),
    );

    expect(fake.estimate).toHaveBeenCalledTimes(1);
  });

  it('reads a status from the operations list', async () => {
    const fake = fakeClient();
    fake.operations.mockResolvedValue([
      {
        order_id: 'abc',
        status: 'completed',
        symbol: 'GGAL',
        executed: { qty: 1, price: 5990, amount: 5990 },
      },
    ] as never);
    const service = new ManualTradingService(appConfig(), asClient(fake));

    const status = await service.status('abc', 30);

    expect(status).toMatchObject({
      status: 'executed',
      symbol: 'GGAL',
      executedQuantity: 1,
      executedPriceCents: 599_000n,
      executedAmountCents: 599_000n,
    });
  });

  it('answers unknown when the order is not in the operations', async () => {
    const service = new ManualTradingService(appConfig(), asClient(fakeClient()));

    await expect(service.status('missing', 30)).resolves.toMatchObject({
      status: 'unknown',
      orderId: 'missing',
    });
  });

  it('cancels an order', async () => {
    const fake = fakeClient();
    const service = new ManualTradingService(appConfig(), asClient(fake));

    await expect(service.cancel('abc')).resolves.toEqual({ cancelled: true });
    expect(fake.cancelOrder).toHaveBeenCalledWith('abc');
  });
});
