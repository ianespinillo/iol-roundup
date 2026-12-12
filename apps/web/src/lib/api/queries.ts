/**
 * Query options per resource, shared by the client hooks and server prefetch.
 * Pass `token` only on the server.
 */
import { queryOptions } from '@tanstack/react-query';
import {
  adminOrderListSchema,
  cardSchema,
  chatMessageListSchema,
  chatSessionListSchema,
  earmarkListSchema,
  iolAccountSchema,
  iolActivityListSchema,
  marketInstrumentsSchema,
  mcpToolCallListSchema,
  meSchema,
  merchantListSchema,
  portfolioSchema,
  quoteSchema,
  reconciliationSchema,
  routeListSchema,
  routeSchema,
  strategyPreviewSchema,
  strategySchema,
  type TransactionStatus,
  transactionDetailSchema,
  transactionListSchema,
  walletBalancesSchema,
} from '@iol-roundup/shared';
import { ApiRequestError, apiJson } from './http';
import { type ActivityFilters, qk, type TxFilters } from './query-keys';

const PENDING: TransactionStatus[] = ['AUTHORIZED', 'ROUNDED', 'ALLOCATED', 'EXECUTING'];
export const isPendingStatus = (status: TransactionStatus) => PENDING.includes(status);
const POLL_MS = 2_000;

export const meQuery = (token?: string) =>
  queryOptions({
    queryKey: qk.me,
    queryFn: () => apiJson(meSchema, '/me', { token }),
  });

export const balancesQuery = (token?: string) =>
  queryOptions({
    queryKey: qk.balances,
    queryFn: () => apiJson(walletBalancesSchema, '/wallet/balances', { token }),
  });

/** `null` when the user has no card yet. */
export const cardQuery = () =>
  queryOptions({
    queryKey: qk.card,
    queryFn: () =>
      apiJson(cardSchema, '/cards/me').catch((error: unknown) => {
        if (error instanceof ApiRequestError && error.code === 'CARD_NOT_FOUND') return null;
        throw error;
      }),
  });

export const earmarksQuery = () =>
  queryOptions({
    queryKey: qk.earmarks,
    queryFn: () => apiJson(earmarkListSchema, '/earmarks'),
  });

export const merchantsQuery = () =>
  queryOptions({
    queryKey: qk.merchants,
    queryFn: () => apiJson(merchantListSchema, '/merchants'),
  });

export const transactionsQuery = (filters: TxFilters) =>
  queryOptions({
    queryKey: qk.transactions(filters),
    queryFn: () => {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(filters)) {
        if (value !== undefined && value !== '') params.set(key, String(value));
      }
      return apiJson(transactionListSchema, `/transactions?${params}`);
    },
    refetchInterval: (query) =>
      query.state.data?.items.some((item) => isPendingStatus(item.status)) ? POLL_MS : false,
  });

export const transactionQuery = (id: string) =>
  queryOptions({
    queryKey: qk.transaction(id),
    queryFn: () => apiJson(transactionDetailSchema, `/transactions/${encodeURIComponent(id)}`),
    refetchInterval: (query) =>
      query.state.data && isPendingStatus(query.state.data.status) ? POLL_MS : false,
  });

export const routesQuery = (token?: string) =>
  queryOptions({
    queryKey: qk.routes,
    queryFn: () => apiJson(routeListSchema, '/routes', { token }),
  });

export const routeQuery = (id: string) =>
  queryOptions({
    queryKey: qk.route(id),
    queryFn: () => apiJson(routeSchema, `/routes/${encodeURIComponent(id)}`),
  });

export const strategyQuery = () =>
  queryOptions({
    queryKey: qk.strategy,
    queryFn: () => apiJson(strategySchema, '/strategy'),
  });

export const previewQuery = (amountCents: bigint, merchantId: string) =>
  queryOptions({
    queryKey: qk.preview(amountCents.toString(), merchantId),
    queryFn: () =>
      apiJson(strategyPreviewSchema, '/strategy/preview', {
        method: 'POST',
        body: { amountCents: amountCents.toString(), merchantId },
      }),
  });

export const portfolioQuery = (token?: string) =>
  queryOptions({
    queryKey: qk.portfolio,
    queryFn: () => apiJson(portfolioSchema, '/portfolio', { token }),
  });

/** The real IOL account: balances plus positions. */
export const iolAccountQuery = (token?: string) =>
  queryOptions({
    queryKey: qk.iolAccount,
    queryFn: () => apiJson(iolAccountSchema, '/iol/account', { token }),
    staleTime: 15_000,
  });

/** The real IOL account movements. */
export const iolActivitiesQuery = (filters: ActivityFilters) =>
  queryOptions({
    queryKey: qk.iolActivities(filters),
    queryFn: () => {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(filters)) {
        if (value !== undefined && value !== '') params.set(key, String(value));
      }
      return apiJson(iolActivityListSchema, `/iol/activities?${params}`);
    },
    staleTime: 30_000,
  });

export const quoteQuery = (symbol: string) =>
  queryOptions({
    queryKey: qk.quote(symbol),
    queryFn: () => apiJson(quoteSchema, `/market/quote/${encodeURIComponent(symbol)}`),
    staleTime: 15_000,
  });

/** Every instrument; the picker filters it locally. */
export const instrumentsQuery = () =>
  queryOptions({
    queryKey: qk.instruments,
    queryFn: () => apiJson(marketInstrumentsSchema, '/market/instruments'),
    staleTime: 300_000,
  });

export const adminOrdersQuery = () =>
  queryOptions({
    queryKey: qk.adminOrders,
    queryFn: () => apiJson(adminOrderListSchema, '/admin/orders'),
  });

export const reconciliationQuery = () =>
  queryOptions({
    queryKey: qk.reconciliation,
    queryFn: () => apiJson(reconciliationSchema, '/admin/reconciliation'),
  });

export const adminMcpCallsQuery = () =>
  queryOptions({
    queryKey: qk.adminMcpCalls,
    queryFn: () => apiJson(mcpToolCallListSchema, '/admin/mcp'),
  });

export const chatSessionsQuery = () =>
  queryOptions({
    queryKey: qk.chatSessions,
    queryFn: () => apiJson(chatSessionListSchema, '/chat/sessions'),
  });

/** Read once when a conversation is opened; live replies stay out of Query. */
export const chatMessagesQuery = (id: string) =>
  queryOptions({
    queryKey: qk.chatMessages(id),
    queryFn: () => apiJson(chatMessageListSchema, `/chat/sessions/${id}/messages`),
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
