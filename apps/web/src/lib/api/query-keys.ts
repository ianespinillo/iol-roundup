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

export const qk = {
  me: ['me'] as const,
  balances: ['wallet', 'balances'] as const,
  card: ['cards', 'me'] as const,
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
  quote: (s: string) => ['market', 'quote', s] as const,
  instruments: ['market', 'instruments'] as const,
  chatSessions: ['chat', 'sessions'] as const,
  chatMessages: (id: string) => ['chat', 'sessions', id, 'messages'] as const,
  adminOrders: ['admin', 'orders'] as const,
  reconciliation: ['admin', 'reconciliation'] as const,
  adminMcpCalls: ['admin', 'mcp'] as const,
};
