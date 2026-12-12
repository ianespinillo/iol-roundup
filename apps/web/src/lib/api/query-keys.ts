/** Query key factory (planning 7.4). Keys hold only JSON-safe values. */
export interface TxFilters {
  page: number;
  pageSize: number;
  status?: string;
  merchantId?: string;
  from?: string;
  to?: string;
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
  quote: (s: string) => ['market', 'quote', s] as const,
  search: (q: string) => ['market', 'search', q] as const,
  chatSessions: ['chat', 'sessions'] as const,
  chatMessages: (id: string) => ['chat', 'sessions', id, 'messages'] as const,
  adminOrders: ['admin', 'orders'] as const,
  reconciliation: ['admin', 'reconciliation'] as const,
  adminMcpCalls: ['admin', 'mcp'] as const,
};
