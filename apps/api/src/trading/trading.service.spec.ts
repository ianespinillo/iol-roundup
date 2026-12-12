import type { TradingOrderInput } from '@iol-roundup/shared';
import type { ManualTradingService } from '../execution/manual-trading.service.js';
import type { IolAccountClient } from '../iol-account/iol-account-client.js';
import { TradingService } from './trading.service.js';

const input: TradingOrderInput = {
  symbol: 'GGAL',
  market: 'BCBA',
  side: 'buy',
  orderType: 'limit',
  quantity: 1,
  limitPriceCents: 599_000n,
  settlementTerm: 'T1',
};

function fakeClient() {
  return {
    assetTypes: vi.fn(async () => [{ id: 'acciones', name: 'Acciones' }]),
    panels: vi.fn(async () => [{ id: 'panel', name: 'Todos' }]),
    screener: vi.fn(async () => [
      {
        instrument: { symbol: 'GGAL', name: 'Grupo Galicia', market: 'BCBA', currency: 'ARS' },
        quotes: { last: 5990, change_percent: 1.5, volume: 1000 },
        book: { bid: { price: 5980 }, ask: { price: 5995 } },
      },
      {
        instrument: { symbol: '', name: 'sin ticker', market: 'BCBA', currency: 'ARS' },
        quotes: { last: 1, change_percent: 0, volume: 5 },
      },
    ]),
    asset: vi.fn(async () => ({
      symbol: 'GGAL',
      name: 'Grupo Galicia',
      asset_type: 'Acciones',
      country: 'AR',
      market: 'BCBA',
      currency: 'ARS',
      default_settlement_term: 'T1',
      trading_info: { lot_size: 1, minimum_quantity: 1, minimum_investment: 1 },
    })),
    quote: vi.fn(async () => ({
      symbol: 'GGAL',
      market: 'BCBA',
      currency: 'ARS',
      prices: { current: 5990 },
      lot_size: 1,
      last_updated: '2026-12-12T15:00:00Z',
      maturity_date: null,
    })),
    estimate: vi.fn(async () => ({
      amount: { currency: 'ARS', value: 5990 },
      commission: { currency: 'ARS', value: 29.95 },
      regulatory_fees: {
        vat: { currency: 'ARS', value: 6.29 },
        market_fee: { currency: 'ARS', value: 0.5 },
      },
    })),
  };
}

const asClient = (fake: ReturnType<typeof fakeClient>) =>
  fake as unknown as IolAccountClient;

const manual = {
  config: () => ({ enabled: true, maxOrderCents: 1_000_000n, reason: null }),
} as unknown as ManualTradingService;

describe('trading service', () => {
  it('maps types, panels and the screener', async () => {
    const service = new TradingService(asClient(fakeClient()), manual);

    await expect(service.types('AR')).resolves.toEqual({
      items: [{ id: 'acciones', name: 'Acciones' }],
    });
    await expect(service.panels('AR', 'acciones')).resolves.toEqual({
      items: [{ id: 'panel', name: 'Todos' }],
    });
    const assets = await service.assets({
      country: 'AR',
      type: 'acciones',
      panel: 'panel',
      term: 'T0',
    });
    expect(assets.items).toHaveLength(1);
    expect(assets.items[0]).toMatchObject({
      symbol: 'GGAL',
      lastCents: 599_000n,
      bidCents: 598_000n,
      askCents: 599_500n,
    });
  });

  it('caches the screener within its window', async () => {
    const fake = fakeClient();
    const service = new TradingService(asClient(fake), manual);
    const query = { country: 'AR', type: 'acciones', panel: 'panel', term: 'T0' } as const;

    await service.assets(query);
    await service.assets(query);

    expect(fake.screener).toHaveBeenCalledTimes(1);
  });

  it('maps one asset and its quote', async () => {
    const service = new TradingService(asClient(fakeClient()), manual);

    await expect(service.asset('GGAL', 'BCBA')).resolves.toMatchObject({
      symbol: 'GGAL',
      lotSize: 1,
      defaultSettlementTerm: 'T1',
      minimumInvestmentCents: 100n,
    });
    await expect(service.quote('GGAL', 'BCBA', 'T0')).resolves.toMatchObject({
      symbol: 'GGAL',
      lastCents: 599_000n,
      lotSize: 1,
      maturityDate: null,
    });
  });

  it('maps the cost estimate', async () => {
    const service = new TradingService(asClient(fakeClient()), manual);

    await expect(service.estimate(input)).resolves.toEqual({
      amountCents: 599_000n,
      currency: 'ARS',
      commissionCents: 2_995n,
      vatCents: 629n,
      marketFeeCents: 50n,
    });
  });

  it('answers 503 without credentials', async () => {
    const service = new TradingService(null, manual);

    const error = (await service.types('AR').then(
      () => null,
      (reason: unknown) => reason,
    )) as unknown as { getStatus(): number; getResponse(): unknown };

    expect(error.getStatus()).toBe(503);
    expect(error.getResponse()).toMatchObject({ code: 'IOL_NOT_CONFIGURED' });
  });
});
