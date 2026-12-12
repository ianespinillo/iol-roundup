import type { IolActivityFilters } from '@iol-roundup/shared';
import type { IolAccountClient, RawActivity } from './iol-account-client.js';
import { IolAccountService } from './iol-account.service.js';

const all: IolActivityFilters = {
  movementType: 'all',
  state: 'all',
  currency: 'all',
};

const activity: RawActivity = {
  id: '17235',
  ticket_id: '77',
  activity_type: 'Buy',
  activity_type_id: 1,
  account_type: 'CI AR$',
  trade_date: '2026-12-12T12:35:02.724',
  settlement_date: '2026-12-12T12:35:02.724',
  qty: 2,
  price: 5990,
  currency: 'AR$',
  net_amount: -1234.56,
  fees: { commission: 5, vat: 1.05, other: 0 },
  status: 'completed',
};

function fakeClient() {
  return {
    balances: vi.fn(async () => ({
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
    })),
    positions: vi.fn(async () => ({
      positions: [
        {
          instrument: { symbol: 'GGAL', name: 'Grupo Galicia', type: 'stock', currency: 'ARS' },
          quantity: 2,
          cost_basis: { average_entry_price: 5000, total_cost: 10000 },
          market_value: { current_price: 5990 },
          profit_loss: { unrealized_pl: 1980, unrealized_pl_percent: 19.8 },
          portfolio_weight_percent: 100,
        },
        {
          instrument: { symbol: 'IOLPESOS', name: 'Fondo', type: 'fci', currency: 'ARS' },
          quantity: 1.5,
          cost_basis: { average_entry_price: 100, total_cost: 150 },
          market_value: { current_price: 100 },
          profit_loss: { unrealized_pl: 0, unrealized_pl_percent: 0 },
          portfolio_weight_percent: 0,
        },
      ],
      positions_count: 2,
      total_market_value: 12130,
    })),
    activities: vi.fn(async () => [activity]),
    operations: vi.fn(async () => [
      { ticket_id: '77', symbol: 'GGAL', description: 'Grupo Galicia' },
    ]),
  };
}

const client = (fake: ReturnType<typeof fakeClient>) =>
  fake as unknown as IolAccountClient;

describe('IOL account service', () => {
  beforeEach(() => {
    vi.useRealTimers();
  });

  it('maps balances and positions to cents without floats', async () => {
    const service = new IolAccountService(client(fakeClient()));

    const account = await service.account();

    expect(account.balances.ars.availableCents.t0).toBe(1_000_000_000n);
    expect(account.balances.usd.availableCents.t0).toBe(1_000_000n);
    expect(account.balances.ars.availableForWithdrawalCents).toBe(1_000_000_000n);
    expect(account.positions).toHaveLength(2);
    expect(account.positions[0]).toMatchObject({
      symbol: 'GGAL',
      marketValueCents: 1_198_000n,
      unrealizedPlCents: 198_000n,
    });
    // 1.5 units at 100.00: fractional quantities become exact cents.
    expect(account.positions[1]!.marketValueCents).toBe(15_000n);
    expect(account.totalMarketValueCents).toBe(1_213_000n);
    expect(account.positionsCount).toBe(2);
  });

  it('enriches an activity with the symbol of its operation', async () => {
    const fake = fakeClient();
    const service = new IolAccountService(client(fake));

    const list = await service.activities(all);

    expect(list.total).toBe(1);
    expect(list.items[0]).toMatchObject({
      id: '17235',
      type: 'Buy',
      symbol: 'GGAL',
      description: 'Grupo Galicia',
      netAmountCents: -123_456n,
      priceCents: 599_000n,
      feesCents: 605n,
      currency: 'ARS',
    });
    expect(list.items[0]!.tradeDate).toBe('2026-12-12T15:35:02.724Z');
    expect(fake.activities).toHaveBeenCalledWith(
      expect.objectContaining({ startDate: expect.any(String), endDate: expect.any(String) }),
    );
  });

  it('defaults the range to the last 30 days', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
    const fake = fakeClient();
    const service = new IolAccountService(client(fake));

    await service.activities(all);

    expect(fake.activities).toHaveBeenCalledWith(
      expect.objectContaining({ startDate: '2026-11-12', endDate: '2026-12-12' }),
    );
  });

  it('rejects an inverted or oversized range', async () => {
    const service = new IolAccountService(client(fakeClient()));
    const status = async (filters: IolActivityFilters) =>
      (
        (await service.activities(filters).then(
          () => null,
          (reason: unknown) => reason,
        )) as unknown as { getStatus(): number }
      ).getStatus();

    expect(await status({ ...all, from: '2026-12-12', to: '2026-12-01' })).toBe(400);
    expect(await status({ ...all, from: '2024-01-01', to: '2026-12-12' })).toBe(400);
  });

  it('answers 503 when the account is not configured', async () => {
    const service = new IolAccountService(null);

    const error = (await service.account().then(
      () => null,
      (reason: unknown) => reason,
    )) as unknown as { getStatus(): number; getResponse(): unknown };

    expect(error.getStatus()).toBe(503);
    expect(error.getResponse()).toMatchObject({ code: 'IOL_NOT_CONFIGURED' });
  });

  it('answers 502 when IOL fails, without leaking details', async () => {
    const fake = fakeClient();
    fake.balances.mockRejectedValue(new Error('network down with test-only-user'));
    const service = new IolAccountService(client(fake));

    const error = (await service.account().then(
      () => null,
      (reason: unknown) => reason,
    )) as unknown as { getStatus(): number; getResponse(): unknown };

    expect(error.getStatus()).toBe(502);
    expect(error.getResponse()).toMatchObject({ code: 'IOL_UNAVAILABLE' });
    expect(JSON.stringify(error.getResponse())).not.toContain('test-only-user');
  });

  it('reads the account once per cache window', async () => {
    const fake = fakeClient();
    const service = new IolAccountService(client(fake));

    await service.account();
    await service.account();

    expect(fake.balances).toHaveBeenCalledTimes(1);
  });
});
