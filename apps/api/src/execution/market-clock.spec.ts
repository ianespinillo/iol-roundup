import { bymaIsOpen } from './market-clock.js';

const at = (iso: string) => bymaIsOpen(new Date(iso));

describe('BYMA hours (planning S9)', () => {
  it('opens on weekdays from 11:00 to 17:00 Argentina time', () => {
    // 2026-12-11 is a Friday; Argentina is UTC-3.
    expect(at('2026-12-11T13:59:59Z')).toBe(false);
    expect(at('2026-12-11T14:00:00Z')).toBe(true);
    expect(at('2026-12-11T19:59:59Z')).toBe(true);
    expect(at('2026-12-11T20:00:00Z')).toBe(false);
  });

  it('stays closed on weekends', () => {
    expect(at('2026-12-12T15:00:00Z')).toBe(false);
    expect(at('2026-12-13T15:00:00Z')).toBe(false);
  });
});
