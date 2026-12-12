import { estimatedFee, limitPrice, planOrder } from './pricing.js';

describe('order pricing (planning 5.3)', () => {
  it('adds a 0.5% buffer to the ask, rounding up', () => {
    expect(limitPrice(10_000n, 'CEDEAR')).toBe(10_050n);
    expect(limitPrice(1n, 'CEDEAR')).toBe(2n);
    expect(estimatedFee(10_050n, 'CEDEAR')).toBe(51n);
  });

  it('buys whole units, counting the commission', () => {
    expect(planOrder(54_960n, 10_000n, 'CEDEAR')).toEqual({
      quantity: 5,
      limitPriceCents: 10_050n,
      feesCents: 252n,
    });
    expect(planOrder(10_100n, 10_000n, 'CEDEAR').quantity).toBe(0);
    expect(planOrder(10_101n, 10_000n, 'CEDEAR').quantity).toBe(1);
  });

  it('subscribes a fund by amount, with no buffer or commission', () => {
    expect(planOrder(54_960n, 100n, 'FCI')).toEqual({
      quantity: 549,
      limitPriceCents: 100n,
      feesCents: 0n,
    });
  });

  it('never plans more than the money there is', () => {
    for (const amount of [1n, 10_101n, 54_960n, 1_000_000_007n]) {
      for (const ask of [1n, 99n, 10_000n, 2_074_000n]) {
        const plan = planOrder(amount, ask, 'CEDEAR');
        const cost = BigInt(plan.quantity) * plan.limitPriceCents + plan.feesCents;
        expect(cost <= amount).toBe(true);
      }
    }
  });
});
