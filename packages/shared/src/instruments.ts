/** Lower case and without accents, so "pinguino" finds "Pingüino". */
const fold = (text: string) =>
  text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/** Instruments whose ticker or name contains the text. */
export function filterInstruments<T extends { symbol: string; description: string }>(
  items: readonly T[],
  query: string,
): T[] {
  const needle = fold(query.trim());
  if (!needle) return [...items];
  return items.filter(
    (item) => fold(item.symbol).includes(needle) || fold(item.description).includes(needle),
  );
}
