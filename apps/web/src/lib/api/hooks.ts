'use client';

/** One hook per resource and per write (planning 7.4). */
import {
  type QueryClient,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  adminOrderSchema,
  authResponseSchema,
  cardSchema,
  type CreateRouteRequest,
  earmarkReleaseResponseSchema,
  IDEMPOTENCY_KEY_HEADER,
  issuedCardSchema,
  type LoginRequest,
  type MerchantInstrument,
  merchantSchema,
  type RegisterRequest,
  type Route,
  routeSchema,
  strategySchema,
  type StrategyUpdate,
  strategyUpdateSchema,
  tradingCancelSchema,
  type TradingOrderInput,
  tradingOrderInputSchema,
  tradingOrderResultSchema,
  transactionDetailSchema,
} from '@iol-roundup/shared';
import { toast } from 'sonner';
import { z } from 'zod';
import { writeToken } from '../session';
import { errorMessage } from './errors';
import { apiFetch, apiJson } from './http';
import * as queries from './queries';
import {
  type ActivityFilters,
  qk,
  type TradingAssetsFilters,
  type TxFilters,
} from './query-keys';

export const useMe = () => useQuery(queries.meQuery());
export const useCard = () => useQuery(queries.cardQuery());
export const useCardBalance = () => useQuery(queries.cardBalancesQuery());
export const useEarmarks = () => useQuery(queries.earmarksQuery());
export const useMerchants = () => useQuery(queries.merchantsQuery());
export const useTransactions = (filters: TxFilters) =>
  useQuery(queries.transactionsQuery(filters));
export const useTransaction = (id: string) => useQuery(queries.transactionQuery(id));
export const useRoutes = () => useQuery(queries.routesQuery());
export const useRoute = (id: string) => useQuery(queries.routeQuery(id));
export const useStrategy = () => useQuery(queries.strategyQuery());
export const usePortfolio = () => useQuery(queries.portfolioQuery());
export const useIolAccount = () => useQuery(queries.iolAccountQuery());
export const useIolActivities = (filters: ActivityFilters) =>
  useQuery(queries.iolActivitiesQuery(filters));
export const useTradingConfig = () => useQuery(queries.tradingConfigQuery());
export const useTradingTypes = (country: string) =>
  useQuery(queries.tradingTypesQuery(country));
export const useTradingPanels = (country: string, type: string) =>
  useQuery(queries.tradingPanelsQuery(country, type));
export const useTradingAssets = (filters: TradingAssetsFilters) =>
  useQuery(queries.tradingAssetsQuery(filters));
export const useTradingAsset = (market: string, symbol: string) =>
  useQuery(queries.tradingAssetQuery(market, symbol));
export const useTradingQuote = (market: string, symbol: string, term: string) =>
  useQuery(queries.tradingQuoteQuery(market, symbol, term));
export const useTradingEstimate = (input: TradingOrderInput | null) =>
  useQuery(queries.tradingEstimateQuery(input));
export const useTradingOrderStatus = (id: string) =>
  useQuery(queries.tradingOrderStatusQuery(id));
export const useQuote = (symbol: string) => useQuery(queries.quoteQuery(symbol));
export const useAdminOrders = () => useQuery(queries.adminOrdersQuery());
export const useAdminMcpCalls = () => useQuery(queries.adminMcpCallsQuery());
export const useReconciliation = () => useQuery(queries.reconciliationQuery());

const onError = (error: unknown) => {
  toast.error(errorMessage(error));
};

function invalidate(client: QueryClient, ...keys: (readonly unknown[])[]) {
  return Promise.all(keys.map((queryKey) => client.invalidateQueries({ queryKey })));
}

function useSignIn<Body>(path: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: Body) =>
      apiJson(authResponseSchema, path, { method: 'POST', body, token: null }),
    onSuccess: ({ token }) => {
      client.clear();
      writeToken(token);
    },
    onError,
  });
}
export const useRegister = () => useSignIn<RegisterRequest>('/auth/register');
export const useLogin = () => useSignIn<LoginRequest>('/auth/login');

export function useIssueCard() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => apiJson(issuedCardSchema, '/cards', { method: 'POST' }),
    onSuccess: ({ card }) => client.setQueryData(qk.card, card),
    onError,
  });
}

export function useSetCardStatus() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'ACTIVE' | 'FROZEN' }) =>
      apiJson(cardSchema, `/cards/${id}/status`, { method: 'PATCH', body: { status } }),
    onSuccess: (card) => client.setQueryData(qk.card, card),
    onError,
  });
}

export function usePurchase() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: { merchantId: string; amountCents: bigint; key: string }) =>
      apiJson(transactionDetailSchema, '/simulator/purchase', {
        method: 'POST',
        headers: { [IDEMPOTENCY_KEY_HEADER]: input.key },
        body: {
          merchantId: input.merchantId,
          amountCents: input.amountCents.toString(),
        },
      }),
    onSuccess: () =>
      invalidate(
        client,
        qk.cardBalances,
        qk.allTransactions,
        qk.portfolio,
        qk.earmarks,
        qk.me,
      ),
    onError,
  });
}

export function usePlaceOrder() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ input, key }: { input: TradingOrderInput; key: string }) =>
      apiJson(tradingOrderResultSchema, '/trading/orders', {
        method: 'POST',
        headers: { [IDEMPOTENCY_KEY_HEADER]: key },
        body: z.encode(tradingOrderInputSchema, input),
      }),
    onSuccess: () =>
      invalidate(client, qk.iolAccount, ['iol', 'activities']),
    onError,
  });
}

export function useCancelOrder() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiJson(
        tradingCancelSchema,
        `/trading/orders/${encodeURIComponent(id)}`,
        { method: 'DELETE' },
      ),
    onSuccess: () => {
      toast.success('Orden cancelada.');
      return invalidate(client, qk.iolAccount, ['iol', 'activities']);
    },
    onError,
  });
}

export function useSaveStrategy() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (update: StrategyUpdate) =>
      apiJson(strategySchema, '/strategy', {
        method: 'PUT',
        body: z.encode(strategyUpdateSchema, update),
      }),
    onSuccess: (strategy) => {
      client.setQueryData(qk.strategy, strategy);
      toast.success('Estrategia guardada.');
      return invalidate(client, qk.me, [...qk.strategy, 'preview']);
    },
    onError,
  });
}

export function useReleaseEarmark() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiJson(earmarkReleaseResponseSchema, `/earmarks/${id}/release`, { method: 'POST' }),
    onSuccess: () => {
      toast.success('Saldo liberado.');
      return invalidate(client, qk.earmarks, qk.me);
    },
    onError,
  });
}

export interface SaveRouteInput {
  /** Present when replacing an existing route. */
  current?: { id: string; version: number };
  route: CreateRouteRequest;
}

/** Optimistic update with rollback; a 409 reloads the server version. */
export function useSaveRoute() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ current, route }: SaveRouteInput) =>
      current
        ? apiJson(routeSchema, `/routes/${current.id}`, {
            method: 'PUT',
            body: { ...route, version: current.version },
          })
        : apiJson(routeSchema, '/routes', { method: 'POST', body: route }),
    onMutate: async ({ current, route }) => {
      if (!current) return {};
      await client.cancelQueries({ queryKey: qk.routes });
      const previous = client.getQueryData<{ items: Route[] }>(qk.routes);
      client.setQueryData<{ items: Route[] }>(qk.routes, (list) =>
        list && {
          items: list.items.map((item) =>
            item.id === current.id ? { ...item, name: route.name } : item,
          ),
        },
      );
      return { previous };
    },
    onError: (error, _input, context) => {
      if (context?.previous) client.setQueryData(qk.routes, context.previous);
      onError(error);
    },
    onSuccess: (saved) => {
      client.setQueryData(qk.route(saved.id), saved);
      client.setQueryData<{ items: Route[] }>(qk.routes, (list) => {
        if (!list) return list;
        const known = list.items.some((item) => item.id === saved.id);
        return {
          items: known
            ? list.items.map((item) => (item.id === saved.id ? saved : item))
            : [...list.items, saved],
        };
      });
    },
    // Not returned: a slow refetch must not delay the mutation result.
    onSettled: () => {
      void invalidate(client, qk.routes);
    },
  });
}

export function useActivateRoute() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiJson(routeSchema, `/routes/${id}/activate`, { method: 'POST' }),
    onSuccess: () => {
      toast.success('Ruta activada.');
      return invalidate(client, qk.routes, qk.strategy, qk.me);
    },
    onError,
  });
}

export function useDeleteRoute() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      await apiFetch(`/routes/${id}`, { method: 'DELETE' });
    },
    onSuccess: (_result, id) => {
      client.removeQueries({ queryKey: qk.route(id) });
      toast.success('Ruta borrada.');
      return invalidate(client, qk.routes, qk.strategy, qk.me);
    },
    onError,
  });
}

export function useRetryOrder() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, confirmedNotPlaced }: { id: string; confirmedNotPlaced?: boolean }) =>
      apiJson(adminOrderSchema, `/admin/orders/${id}/retry`, {
        method: 'POST',
        body: { confirmedNotPlaced },
      }),
    onSuccess: () => {
      toast.success('Reintento enviado.');
    },
    onError,
    onSettled: () => invalidate(client, qk.adminOrders, qk.reconciliation),
  });
}

export function useSetMerchantInstrument() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, instrument }: { id: string; instrument: MerchantInstrument | null }) =>
      apiJson(merchantSchema, `/admin/merchants/${id}/instrument`, {
        method: instrument ? 'PUT' : 'DELETE',
        body: instrument ?? undefined,
      }),
    onSuccess: () => {
      toast.success('Mapeo actualizado.');
      return invalidate(client, qk.merchants);
    },
    onError,
  });
}
