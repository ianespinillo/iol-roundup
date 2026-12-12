/** Query key factory (planning 7.4). Keys hold only JSON-safe values. */
export interface TxFilters {
  page: number;
  pageSize: number;
  status?: string;
  merchantId?: string;
  from?: string;
  to?: string;
}

/** Query of `GET /iol/activities`. */
export interface ActivityFilters {
  from?: string;
  to?: string;
  movementType?: string;
  state?: string;
  currency?: string;
}

/** Query of `GET /trading/assets`. */
export interface TradingAssetsFilters {
  country: string;
  type: string;
  panel: string;
  term: string;
}

export const qk = {
  me: ['me'] as const,
  card: ['cards', 'me'] as const,
  walletBalances: ['wallet', 'balances'] as const,
  earmarks: ['earmarks'] as const,
  merchants: ['merchants'] as const,
  allTransactions: ['transactions'] as const,
  transactions: (f: TxFilters) => ['transactions', f] as const,
  transaction: (id: string) => ['transactions', id] as const,
  routes: ['routes'] as const,
  route: (id: string) => ['routes', id] as const,
  strategy: ['strategy'] as const,
  preview: (amountCents: string, merchantId: string) =>
    ['strategy', 'preview', amountCents, merchantId] as const,
  portfolio: ['portfolio'] as const,
  iolAccount: ['iol', 'account'] as const,
  iolActivities: (f: ActivityFilters) => ['iol', 'activities', f] as const,
  tradingConfig: ['trading', 'config'] as const,
  tradingTypes: (country: string) => ['trading', 'types', country] as const,
  tradingPanels: (country: string, type: string) =>
    ['trading', 'panels', country, type] as const,
  tradingAssets: (f: TradingAssetsFilters) => ['trading', 'assets', f] as const,
  tradingAsset: (market: string, symbol: string) =>
    ['trading', 'asset', market, symbol] as const,
  tradingQuote: (market: string, symbol: string, term: string) =>
    ['trading', 'quote', market, symbol, term] as const,
  tradingOrder: (id: string) => ['trading', 'order', id] as const,
  quote: (s: string) => ['market', 'quote', s] as const,
  instruments: ['market', 'instruments'] as const,
  chatSessions: ['chat', 'sessions'] as const,
  chatMessages: (id: string) => ['chat', 'sessions', id, 'messages'] as const,
  adminOrders: ['admin', 'orders'] as const,
  reconciliation: ['admin', 'reconciliation'] as const,
  adminMcpCalls: ['admin', 'mcp'] as const,
};
