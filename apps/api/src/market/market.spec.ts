import { FixtureQuoteProvider } from './fixture-quote.provider.js';
import { MarketService } from './market.service.js';

describe('fixture quotes', () => {
  const provider = new FixtureQuoteProvider();

  it('gives the same quote every time', async () => {
    const first = await provider.quote('SPY', 'bCBA');

    expect(first).toMatchObject({
      symbol: 'SPY',
      market: 'bCBA',
      instrumentType: 'CEDEAR',
      lastCents: 2_074_000n,
      askCents: 2_074_000n,
    });
    expect(await provider.quote('SPY', 'bCBA')).toEqual(first);
  });

  it('knows no other symbol or market', async () => {
    await expect(provider.quote('NOPE', 'bCBA')).resolves.toBeNull();
    await expect(provider.quote('SPY', 'nYSE')).resolves.toBeNull();
  });

  it('searches by symbol or name, ignoring case', async () => {
    expect((await provider.search('spy')).map((item) => item.symbol)).toEqual(['SPY']);
    expect((await provider.search('coca')).map((item) => item.symbol)).toEqual(['KO']);
    await expect(provider.find('KO', 'bCBA')).resolves.toMatchObject({ description: 'Coca-Cola' });
    await expect(provider.find('NOPE', 'bCBA')).resolves.toBeNull();
  });

  it('rejects a stock without a CEDEAR', async () => {
    const market = new MarketService(provider);

    await expect(
      market.requireKnown([{ symbol: 'GGAL', market: 'bCBA', path: 'graph.nodes.a' }]),
    ).rejects.toMatchObject({
      response: { code: 'ONLY_CEDEARS' },
    });
  });
});

describe('quote cache', () => {
  it('keeps a quote for as long as the provider allows', async () => {
    let now = 0;
    const provider = new FixtureQuoteProvider();
    Object.assign(provider, { cacheMs: 20_000 });
    const market = new MarketService(provider, () => now);
    const spy = vi.spyOn(provider, 'quote');

    await market.quote('SPY', 'bCBA');
    now = 19_999;
    await market.quote('SPY', 'bCBA');
    expect(spy).toHaveBeenCalledTimes(1);

    now = 20_000;
    await market.quote('SPY', 'bCBA');
    expect(spy).toHaveBeenCalledTimes(2);
  });
});
