/*
 * Client for the newer IOL API (`api.iolinversiones.com`): account balances,
 * positions, movements, market data and trading operations. Only the
 * `execution` module calls `placeOrder`; the rest is read-only.
 */
export interface IolAccountCredentials {
  baseUrl: string;
  username: string;
  password: string;
}

export class IolAccountError extends Error {}

export interface RawTermBalances {
  t0?: unknown;
  t1?: unknown;
  t2?: unknown;
  t3?: unknown;
}

export interface RawCurrencyBalance {
  currency?: unknown;
  totals?: RawTermBalances | null;
  available?: RawTermBalances | null;
  committed?: RawTermBalances | null;
  available_for_withdrawal?: unknown;
}

export interface RawBalances {
  ars?: RawCurrencyBalance | null;
  usd?: RawCurrencyBalance | null;
}

export interface RawPosition {
  instrument?: {
    symbol?: unknown;
    name?: unknown;
    type?: unknown;
    currency?: unknown;
  } | null;
  quantity?: unknown;
  cost_basis?: { average_entry_price?: unknown; total_cost?: unknown } | null;
  market_value?: { current_price?: unknown } | null;
  profit_loss?: { unrealized_pl?: unknown; unrealized_pl_percent?: unknown } | null;
  portfolio_weight_percent?: unknown;
}

export interface RawPositions {
  positions?: RawPosition[] | null;
  positions_count?: unknown;
  total_market_value?: unknown;
}

export interface RawActivity {
  id?: unknown;
  ticket_id?: unknown;
  activity_type?: unknown;
  activity_type_id?: unknown;
  account_type?: unknown;
  trade_date?: unknown;
  settlement_date?: unknown;
  qty?: unknown;
  price?: unknown;
  currency?: unknown;
  net_amount?: unknown;
  fees?: { commission?: unknown; vat?: unknown; other?: unknown } | null;
  status?: unknown;
}

export interface RawOperation {
  ticket_id?: unknown;
  symbol?: unknown;
  description?: unknown;
  type?: unknown;
  status?: unknown;
  order_id?: unknown;
  executed?: {
    qty?: unknown;
    price?: unknown;
    amount?: unknown;
  } | null;
}

export interface ActivityQuery {
  startDate: string;
  endDate: string;
  movementType?: string;
  state?: string;
  currency?: string;
  country?: string;
}

export interface RawAssetType {
  id?: unknown;
  name?: unknown;
}

export interface RawPanel {
  id?: unknown;
  name?: unknown;
}

export interface RawScreenerItem {
  instrument?: {
    symbol?: unknown;
    name?: unknown;
    market?: unknown;
    currency?: unknown;
  } | null;
  quotes?: {
    last?: unknown;
    change_percent?: unknown;
    volume?: unknown;
  } | null;
  book?: {
    bid?: { price?: unknown; size?: unknown } | null;
    ask?: { price?: unknown; size?: unknown } | null;
  } | null;
}

export interface RawAsset {
  symbol?: unknown;
  name?: unknown;
  asset_type?: unknown;
  country?: unknown;
  market?: unknown;
  currency?: unknown;
  default_settlement_term?: unknown;
  trading_info?: {
    lot_size?: unknown;
    minimum_quantity?: unknown;
    minimum_investment?: unknown;
  } | null;
}

export interface RawQuote {
  symbol?: unknown;
  market?: unknown;
  settlement_term?: unknown;
  currency?: unknown;
  prices?: { current?: unknown } | null;
  lot_size?: unknown;
  last_updated?: unknown;
  maturity_date?: unknown;
}

export interface RawEstimate {
  amount?: { currency?: unknown; value?: unknown } | null;
  commission?: { currency?: unknown; value?: unknown } | null;
  regulatory_fees?: {
    vat?: { currency?: unknown; value?: unknown } | null;
    market_fee?: { currency?: unknown; value?: unknown } | null;
  } | null;
}

export interface RawOrderReply {
  data?: {
    order_id?: unknown;
    successful_purchase?: unknown;
    messages?: { code?: unknown; message?: unknown }[] | null;
  } | null;
  error?: { message?: unknown } | null;
}

export interface RawReply {
  status: number;
  body: unknown;
}

export interface Token {
  access: string;
  refresh: string;
  expiresAt: number;
}

const TIMEOUT_MS = 10_000;
/** Renew this long before the access token expires. */
const MARGIN_MS = 60_000;

/** IOL sends JSON numbers; two decimals become cents without floats. */
export function toCents(value: unknown, signed = false): bigint | null {
  const text =
    typeof value === 'number' && Number.isFinite(value)
      ? value.toFixed(2)
      : typeof value === 'string'
        ? value.trim()
        : '';
  const match = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(text);
  if (!match) return null;
  const [, sign, whole, fraction = ''] = match;
  if (!signed && sign === '-') return null;
  const cents = BigInt(whole!) * 100n + BigInt(fraction.padEnd(2, '0'));
  return sign === '-' ? -cents : cents;
}

/** Timestamps without a zone are Argentina time. */
export function toIso(value: unknown, fallback: number): string {
  const text = typeof value === 'string' ? value : '';
  const zoned = /(Z|[+-]\d\d:\d\d)$/.test(text) ? text : `${text}-03:00`;
  const date = new Date(zoned);
  return new Date(Number.isNaN(date.getTime()) ? fallback : date).toISOString();
}

const text = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? `${value}` : '';

export class IolAccountClient {
  private readonly base: URL;
  private current?: Token;
  private pending?: Promise<Token>;

  constructor(
    private readonly credentials: IolAccountCredentials,
    private readonly fetcher: typeof fetch = fetch,
    private readonly now: () => number = Date.now,
  ) {
    this.base = new URL(credentials.baseUrl);
    const { protocol, hostname } = this.base;
    if (protocol !== 'https:' || !hostname.endsWith('.iolinversiones.com')) {
      throw new IolAccountError(
        'IOL_ACCOUNT_BASE_URL must be https on iolinversiones.com',
      );
    }
  }

  /** Absolute address of an API path, on the validated host. */
  url(path: string): URL {
    return new URL(path, this.base);
  }

  /** Removes the password and tokens from text that will be stored. */
  redact(value: string): string {
    return [this.credentials.password, this.current?.access, this.current?.refresh]
      .filter((secret): secret is string => !!secret)
      .reduce((clean, secret) => clean.replaceAll(secret, '[redacted]'), value);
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

  forget(): void {
    this.current = undefined;
  }

  async balances(): Promise<RawBalances> {
    return this.data<RawBalances>('/broker/accounts/AR/balances');
  }

  async positions(valuationCurrency = 'ARS'): Promise<RawPositions> {
    const query = new URLSearchParams({ valuation_currency: valuationCurrency });
    return this.data<RawPositions>(
      `/broker/accounts/AR/positions?${query.toString()}`,
    );
  }

  async activities(query: ActivityQuery): Promise<RawActivity[]> {
    const params = new URLSearchParams({
      start_date: query.startDate,
      end_date: query.endDate,
      movement_type: query.movementType ?? 'all',
      state: query.state ?? 'all',
      country: 'AR',
      currency: query.currency ?? 'all',
    });
    const body = await this.envelope(`/broker/accounts/activities?${params.toString()}`);
    if (!Array.isArray(body.data)) {
      throw new IolAccountError('IOL activities answer has an unexpected shape');
    }
    return body.data as RawActivity[];
  }

  /** Trading operations, used to name the symbol of an activity. */
  async operations(query: ActivityQuery): Promise<RawOperation[]> {
    const params = new URLSearchParams({
      start_date: query.startDate,
      end_date: query.endDate,
      country: query.country ?? 'all',
      currency: query.currency ?? 'all',
      state: query.state ?? 'all',
    });
    const body = await this.envelope(
      `/broker/accounts/activities/operations?${params.toString()}`,
    );
    if (!Array.isArray(body.data)) {
      throw new IolAccountError('IOL operations answer has an unexpected shape');
    }
    return body.data as RawOperation[];
  }

  async assetTypes(country: 'AR' | 'US'): Promise<RawAssetType[]> {
    return this.listData<RawAssetType>(`/broker/assets/types?country=${country}`);
  }

  async panels(country: 'AR' | 'US', assetType: string): Promise<RawPanel[]> {
    const query = new URLSearchParams({ country, asset_type: assetType });
    return this.listData<RawPanel>(`/broker/assets/panels?${query.toString()}`);
  }

  async screener(
    country: 'AR' | 'US',
    assetType: string,
    panel: string,
    term: 'T0' | 'T1',
  ): Promise<RawScreenerItem[]> {
    const query = new URLSearchParams({
      country,
      asset_type: assetType,
      panel,
      term,
    });
    return this.listData<RawScreenerItem>(
      `/broker/market-data/screener?${query.toString()}`,
    );
  }

  async asset(symbol: string, market: string): Promise<RawAsset> {
    return this.data<RawAsset>(
      `/broker/assets/${encodeURIComponent(symbol)}?market=${encodeURIComponent(market)}`,
    );
  }

  async quote(
    symbol: string,
    market: string,
    term: 'T0' | 'T1',
  ): Promise<RawQuote> {
    return this.data<RawQuote>(
      `/broker/market-data/${encodeURIComponent(symbol)}/quote?market=${encodeURIComponent(market)}&term=${term}`,
    );
  }

  async estimate(body: unknown): Promise<RawEstimate> {
    return this.postData<RawEstimate>('/broker/orders/estimate', body);
  }

  /** Sends at most one order per call. The caller classifies the answer. */
  async placeOrder(body: unknown, idempotencyKey: string): Promise<RawReply> {
    return this.send('/broker/orders', 'POST', body, idempotencyKey);
  }

  async cancelOrder(orderId: string): Promise<RawReply> {
    return this.send(`/broker/orders/${encodeURIComponent(orderId)}`, 'DELETE');
  }

  private async listData<T>(path: string): Promise<T[]> {
    const body = await this.envelope(path);
    if (!Array.isArray(body.data)) {
      throw new IolAccountError('IOL answer has an unexpected shape');
    }
    return body.data as T[];
  }

  private async postData<T>(path: string, payload: unknown): Promise<T> {
    const response = await this.write(path, 'POST', payload);
    if (!response.ok) {
      throw new IolAccountError(`IOL trading answered HTTP ${response.status}`);
    }
    const body = (await response.json().catch(() => null)) as {
      data?: unknown;
      error?: { message?: unknown } | null;
    } | null;
    if (!body || body.error || body.data === null || typeof body.data !== 'object') {
      const message = text(body?.error?.message) || 'unreadable answer';
      throw new IolAccountError(`IOL trading answered an error: ${message}`);
    }
    return body.data as T;
  }

  /** A POST/DELETE that returns its status instead of throwing. */
  private async send(
    path: string,
    method: 'POST' | 'DELETE',
    payload?: unknown,
    idempotencyKey?: string,
  ): Promise<RawReply> {
    let response = await this.write(path, method, payload, idempotencyKey);
    // A 401 placed nothing; the idempotency key makes the retry safe.
    if (response.status === 401) {
      this.current = undefined;
      response = await this.write(path, method, payload, idempotencyKey);
    }
    const raw = this.redact(await response.text());
    let body: unknown = raw.slice(0, 2_000);
    try {
      body = JSON.parse(raw) as unknown;
    } catch {
      // Keep the text; the caller only stores a bounded copy.
    }
    return { status: response.status, body };
  }

  private async write(
    path: string,
    method: 'POST' | 'DELETE',
    payload?: unknown,
    idempotencyKey?: string,
  ): Promise<Response> {
    const token = await this.token();
    return this.fetcher(this.url(path), {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        ...(payload === undefined ? {} : { 'content-type': 'application/json' }),
        ...(idempotencyKey ? { 'X-Idempotency-Key': idempotencyKey } : {}),
      },
      body: payload === undefined ? undefined : JSON.stringify(payload),
      // A redirect must not send the order a second time.
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  }

  private async data<T>(path: string): Promise<T> {
    const body = await this.envelope(path);
    if (body.data === null || typeof body.data !== 'object') {
      throw new IolAccountError('IOL answer has no data');
    }
    return body.data as T;
  }

  private async envelope(path: string): Promise<{ data?: unknown }> {
    const response = await this.read(path);
    if (!response.ok) {
      throw new IolAccountError(`IOL account answered HTTP ${response.status}`);
    }
    const body = (await response.json().catch(() => null)) as
      | { data?: unknown; error?: { message?: unknown } | null }
      | null;
    if (!body || body.error) {
      const message = text(body?.error?.message) || 'unreadable answer';
      throw new IolAccountError(`IOL account answered an error: ${message}`);
    }
    return body;
  }

  /** An authenticated GET, retried once with a new token after a 401. */
  private async read(path: string): Promise<Response> {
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
    const refreshed = this.current
      ? await this.grant({
          grant_type: 'refresh_token',
          refresh_token: this.current.refresh,
        }).catch(() => undefined)
      : undefined;
    this.current =
      refreshed ??
      (await this.grant({
        grant_type: 'password',
        username: this.credentials.username,
        password: this.credentials.password,
      }));
    return this.current;
  }

  private async grant(params: Record<string, string>): Promise<Token> {
    const response = await this.fetcher(this.url('/auth/token'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(params),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = (await response.json().catch(() => ({}))) as {
      data?: {
        access_token?: unknown;
        refresh_token?: unknown;
        expires_in?: unknown;
      };
      error?: { message?: unknown } | null;
    };
    const access = body.data?.access_token;
    if (!response.ok || typeof access !== 'string' || !access) {
      const message = text(body.error?.message) || `HTTP ${response.status}`;
      throw new IolAccountError(`IOL login failed: ${message}`);
    }
    const expiresIn =
      typeof body.data?.expires_in === 'number' && body.data.expires_in > 0
        ? body.data.expires_in
        : 900;
    return {
      access,
      refresh: typeof body.data?.refresh_token === 'string' ? body.data.refresh_token : '',
      expiresAt: this.now() + expiresIn * 1000,
    };
  }
}
