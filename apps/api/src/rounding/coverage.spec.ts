import { cover } from './coverage.js';

const required = 54_960n;

describe('cover (planning 5.1, assumption A1)', () => {
  it('takes everything from SPENDABLE when it is enough', () => {
    expect(
      cover(required, { spendable: 364_960n, carryOver: 0n, investableFree: 0n }),
    ).toEqual({
      spendable: 54_960n,
      carryOver: 0n,
      investableFree: 0n,
      carryIn: 0n,
      shortfall: 0n,
    });
  });

  it('uses SPENDABLE, then CARRY_OVER, then free INVESTABLE', () => {
    expect(
      cover(required, {
        spendable: 14_960n,
        carryOver: 30_000n,
        investableFree: 20_000n,
      }),
    ).toEqual({
      spendable: 14_960n,
      carryOver: 30_000n,
      investableFree: 10_000n,
      carryIn: 0n,
      shortfall: 0n,
    });
  });

  it('cancels without touching any source when short $400,00', () => {
    expect(
      cover(required, { spendable: 4_960n, carryOver: 10_000n, investableFree: 0n }),
    ).toEqual({
      spendable: 0n,
      carryOver: 0n,
      investableFree: 0n,
      carryIn: 0n,
      shortfall: 40_000n,
    });
  });

  it('carries in only the CARRY_OVER left after coverage', () => {
    expect(
      cover(required, { spendable: 50_000n, carryOver: 32_000n, investableFree: 0n }),
    ).toMatchObject({ spendable: 50_000n, carryOver: 4_960n, carryIn: 27_040n });
  });

  it('carries in the whole CARRY_OVER when nothing is required', () => {
    expect(
      cover(0n, { spendable: 0n, carryOver: 32_000n, investableFree: 0n }),
    ).toMatchObject({ carryIn: 32_000n, shortfall: 0n });
  });
});
