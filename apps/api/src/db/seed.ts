import type { InstrumentType } from '@iol-roundup/shared';
import { inArray } from 'drizzle-orm';
import type { Db } from './db.js';
import { merchantInstruments, merchants } from './schema.js';

interface SeedMerchant {
  name: string;
  mcc: string;
  /** Tickers have not been checked against IOL yet (planning C11). */
  instrument?: [symbol: string, type: InstrumentType];
}

const SEED: SeedMerchant[] = [
  { name: "McDonald's", mcc: '5814', instrument: ['MCD', 'CEDEAR'] },
  { name: 'Coca-Cola Store', mcc: '5499', instrument: ['KO', 'CEDEAR'] },
  { name: 'Mercado Libre', mcc: '5999', instrument: ['MELI', 'CEDEAR'] },
  { name: 'Banco Galicia', mcc: '6012', instrument: ['GGAL', 'ACCION'] },
  { name: 'Estación YPF', mcc: '5541', instrument: ['YPFD', 'ACCION'] },
  { name: 'Apple Store', mcc: '5732', instrument: ['AAPL', 'CEDEAR'] },
  { name: 'Amazon', mcc: '5942', instrument: ['AMZN', 'CEDEAR'] },
  { name: 'Netflix', mcc: '4899', instrument: ['NFLX', 'CEDEAR'] },
  { name: 'Disney+', mcc: '7841', instrument: ['DISN', 'CEDEAR'] },
  { name: 'Starbucks', mcc: '5814', instrument: ['SBUX', 'CEDEAR'] },
  { name: 'Nike', mcc: '5661', instrument: ['NKE', 'CEDEAR'] },
  { name: 'Walmart', mcc: '5411', instrument: ['WMT', 'CEDEAR'] },
  { name: 'Kiosco La Esquina', mcc: '5499' },
  { name: 'Panadería San José', mcc: '5462' },
  { name: 'Verdulería Don Pedro', mcc: '5423' },
  { name: 'Carnicería El Novillo', mcc: '5422' },
  { name: 'Farmacia del Centro', mcc: '5912' },
  { name: 'Librería Rayuela', mcc: '5942' },
  { name: 'Ferretería El Tornillo', mcc: '5251' },
  { name: 'Peluquería Estilo', mcc: '7230' },
  { name: 'Parrilla Los Amigos', mcc: '5812' },
  { name: 'Heladería Italia', mcc: '5814' },
  { name: 'Lavadero Burbujas', mcc: '7211' },
  { name: 'Gimnasio Fuerza', mcc: '7997' },
];

/** Inserts the demo catalogue. Existing merchants and mappings are kept. */
export async function seedMerchants(db: Db): Promise<number> {
  await db.transaction(async (tx) => {
    const inserted = await tx
      .insert(merchants)
      .values(SEED.map(({ name, mcc }) => ({ name, mcc })))
      .onConflictDoNothing()
      .returning({ id: merchants.id, name: merchants.name });
    // Only new merchants get a mapping, so admin edits survive a reseed.
    const fresh = new Map(inserted.map((row) => [row.name, row.id]));
    const mappings = SEED.flatMap(({ name, instrument }) => {
      const merchantId = fresh.get(name);
      return merchantId && instrument
        ? [
            {
              merchantId,
              symbol: instrument[0],
              market: 'bCBA',
              instrumentType: instrument[1],
            },
          ]
        : [];
    });
    if (mappings.length > 0) {
      await tx.insert(merchantInstruments).values(mappings);
    }
  });
  const rows = await db
    .select({ id: merchants.id })
    .from(merchants)
    .where(
      inArray(
        merchants.name,
        SEED.map((merchant) => merchant.name),
      ),
    );
  return rows.length;
}
