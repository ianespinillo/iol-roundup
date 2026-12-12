/*
 * Read-only client for the IOL REST API: a token, quotes and instrument lists.
 * There is deliberately no method that sends an order: that lives in the
 * `execution` module.
 */

export interface IolCredentials {
  baseUrl: string;
  username: string;
  password: string;
}

export interface IolQuote {
  lastCents: bigint;
  bidCents: bigint | null;
  askCents: bigint | null;
  asOf: string;
  description: string | null;
}

export class IolError extends Error {}

/** One row of an instrument list. */
export interface IolListing {
  symbol: string;
  description: string;
  /** `null` when it has no price yet. */
  lastCents: bigint | null;
  bidCents: bigint | null;
  askCents: bigint | null;
  asOf: string;
}

export type IolList = 'acciones' | 'cedears' | 'fci';

const LIST_PATHS: Record<IolList, string> = {
  acciones: '/api/v2/Cotizaciones/acciones/argentina/Todos',
  cedears: '/api/v2/Cotizaciones/cedears/argentina/Todos',
  fci: '/api/v2/Titulos/FCI',
};

/** Panels answer `1`; the documented enum says `peso_Argentino`. */
const PESOS = new Set(['1', 'peso_Argentino']);

interface ListRow {
  simbolo?: unknown;
  descripcion?: unknown;
  ultimoPrecio?: unknown;
  /** Funds name their unit value and its date differently. */
  ultimoOperado?: unknown;
  moneda?: unknown;
  puntas?: { precioCompra?: unknown; precioVenta?: unknown } | null;
  fecha?: unknown;
  fechaCorte?: unknown;
}

interface Token {
  access: string;
  refresh: string;
  expiresAt: number;
}

const TIMEOUT_MS = 10_000;
/** Renew this long before the 20 minute expiry. */
const MARGIN_MS = 60_000;

/** IOL sends JSON numbers; they become cents through their two decimals. */
function toCents(value: unknown): bigint | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    return null;
  }
  return BigInt(value.toFixed(2).replace('.', ''));
}

const toText = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? `${value}` : '';

/** Timestamps without a zone are Argentina time. */
function toIso(value: unknown, fallback: number): string {
  const text = typeof value === 'string' ? value : '';
  const zoned = /(Z|[+-]\d\d:\d\d)$/.test(text) ? text : `${text}-03:00`;
  const date = new Date(zoned);
  return new Date(Number.isNaN(date.getTime()) ? fallback : date).toISOString();
}

export class IolClient {
  private readonly base: URL;
  private current?: Token;
  private pending?: Promise<Token>;

  constructor(
    private readonly credentials: IolCredentials,
    private readonly fetcher: typeof fetch = fetch,
    private readonly now: () => number = Date.now,
  ) {
    this.base = new URL(credentials.baseUrl);
    const { protocol, hostname } = this.base;
    if (protocol !== 'https:' || !hostname.endsWith('.invertironline.com')) {
      throw new IolError(
        'IOL_API_BASE_URL must be https on invertironline.com',
      );
    }
  }

  async token(): Promise<string> {
    if (this.current && this.current.expiresAt - MARGIN_MS > this.now()) {
      return this.current.access;
    }
    this.pending ??= this.renew().finally(() => {
      this.pending = undefined;
    });
    return (await this.pending).access;
  }

  /** Absolute address of an API path, on the validated host. */
  url(path: string): URL {
    return new URL(path, this.base);
  }

  /** Drops the token, so the next call asks for a new one. */
  forget(): void {
    this.current = undefined;
  }

  /** Removes the password and tokens from text that will be stored. */
  redact(text: string): string {
    return [this.credentials.password, this.current?.access, this.current?.refresh]
      .filter((secret): secret is string => !!secret)
      .reduce((clean, secret) => clean.replaceAll(secret, '[redacted]'), text);
  }

  /** `null` when IOL does not know the symbol. */
  async quote(market: string, symbol: string): Promise<IolQuote | null> {
    const path = `/api/v2/${encodeURIComponent(market)}/Titulos/${encodeURIComponent(symbol)}/Cotizacion`;
    const response = await this.read(path);
    if (response.status === 404 || response.status === 400) return null;
    if (!response.ok) {
      throw new IolError(`IOL quote answered HTTP ${response.status}`);
    }
    const body = (await response.json()) as {
      ultimoPrecio?: unknown;
      fechaHora?: unknown;
      descripcionTitulo?: unknown;
      puntas?: { precioCompra?: unknown; precioVenta?: unknown }[] | null;
    };
    const lastCents = toCents(body.ultimoPrecio);
    if (lastCents === null) return null;
    const best = body.puntas?.[0];
    return {
      lastCents,
      bidCents: toCents(best?.precioCompra),
      askCents: toCents(best?.precioVenta),
      asOf: toIso(body.fechaHora, this.now()),
      description:
        typeof body.descripcionTitulo === 'string'
          ? body.descripcionTitulo
          : null,
    };
  }

  /** The peso instruments of one list. */
  async list(name: IolList): Promise<IolListing[]> {
    const response = await this.read(LIST_PATHS[name]);
    if (!response.ok) {
      throw new IolError(`IOL ${name} list answered HTTP ${response.status}`);
    }
    const body = (await response.json().catch(() => null)) as
      | ListRow[]
      | { titulos?: ListRow[] }
      | null;
    const rows = Array.isArray(body) ? body : body?.titulos;
    if (!Array.isArray(rows)) {
      throw new IolError(`IOL ${name} list has an unexpected shape`);
    }
    return rows
      .filter((row) => PESOS.has(toText(row.moneda)))
      .map((row) => ({
        symbol: toText(row.simbolo),
        description: toText(row.descripcion) || toText(row.simbolo),
        lastCents: toCents(row.ultimoPrecio ?? row.ultimoOperado),
        bidCents: toCents(row.puntas?.precioCompra),
        askCents: toCents(row.puntas?.precioVenta),
        asOf: toIso(row.fecha ?? row.fechaCorte, this.now()),
      }));
  }

  /** An authenticated GET, retried once with a new token after a 401. */
  async read(path: string): Promise<Response> {
    const response = await this.get(path);
    if (response.status !== 401) return response;
    this.current = undefined;
    return this.get(path);
  }

  private async get(path: string): Promise<Response> {
    const token = await this.token();
    return this.fetcher(this.url(path), {
      method: 'GET',
      headers: { authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  }

  private async renew(): Promise<Token> {
    const { username, password } = this.credentials;
    const refreshed = this.current
      ? await this.grant({
          grant_type: 'refresh_token',
          refresh_token: this.current.refresh,
        }).catch(() => undefined)
      : undefined;
    this.current =
      refreshed ??
      (await this.grant({ grant_type: 'password', username, password }));
    return this.current;
  }

  private async grant(params: Record<string, string>): Promise<Token> {
    const response = await this.fetcher(new URL('/token', this.base), {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = (await response.json().catch(() => ({}))) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
    };
    if (!response.ok || !body.access_token) {
      throw new IolError(`IOL login answered HTTP ${response.status}`);
    }
    return {
      access: body.access_token,
      refresh: body.refresh_token ?? '',
      expiresAt: this.now() + (body.expires_in ?? 1200) * 1000,
    };
  }
}
