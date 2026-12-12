export const MARKET_CLOCK = Symbol('MARKET_CLOCK');

export interface MarketClock {
  isOpen(): boolean;
}

const BYMA = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Argentina/Buenos_Aires',
  weekday: 'short',
  hour: '2-digit',
  hourCycle: 'h23',
});

/** Weekdays 11:00 to 17:00 (planning S9). Holidays are not considered. */
export function bymaIsOpen(date: Date): boolean {
  const parts = Object.fromEntries(
    BYMA.formatToParts(date).map((part) => [part.type, part.value]),
  );
  const hour = Number(parts.hour);
  return !['Sat', 'Sun'].includes(parts.weekday!) && hour >= 11 && hour < 17;
}

export const marketClock = (hours: 'always' | 'byma'): MarketClock => ({
  isOpen: () => hours === 'always' || bymaIsOpen(new Date()),
});
