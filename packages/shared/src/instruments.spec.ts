import { describe, expect, it } from 'vitest';
import { filterInstruments } from './instruments.js';

const items = [
  { symbol: 'AAPL', description: 'Apple' },
  { symbol: 'KO', description: 'Coca-Cola' },
  { symbol: 'IOLCAMA', description: 'IOL Acciones Pingüino' },
];
const symbols = (query: string) =>
  filterInstruments(items, query).map((item) => item.symbol);

describe('instrument filter', () => {
  it('keeps every instrument without a query', () => {
    expect(symbols('')).toEqual(['AAPL', 'KO', 'IOLCAMA']);
    expect(symbols('   ')).toEqual(['AAPL', 'KO', 'IOLCAMA']);
  });

  it('matches by ticker or name, ignoring case', () => {
    expect(symbols('aap')).toEqual(['AAPL']);
    expect(symbols('COCA')).toEqual(['KO']);
  });

  it('ignores accents on both sides', () => {
    expect(symbols('pinguino')).toEqual(['IOLCAMA']);
    expect(symbols('ápple')).toEqual(['AAPL']);
  });

  it('matches nothing when nothing contains the text', () => {
    expect(symbols('zzz')).toEqual([]);
  });
});
