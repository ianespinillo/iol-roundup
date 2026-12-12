import {
  fundingBreakdownSchema,
  type InvestmentIntent,
  type Order,
  residualPolicySchema,
  strategySnapshotSchema,
  type Transaction,
  type TransactionDetail,
} from '@iol-roundup/shared';
import type { investmentIntents, orders, transactions } from '../db/schema.js';

type TransactionRow = typeof transactions.$inferSelect;
type IntentRow = typeof investmentIntents.$inferSelect;
type OrderRow = typeof orders.$inferSelect;

export function toIntent(row: IntentRow): InvestmentIntent {
  return {
    id: row.id,
    symbol: row.symbol,
    market: row.market,
    amountCents: row.amountCents,
    reason: row.reason,
    routeNodeId: row.routeNodeId,
    status: row.status,
    residualCents: row.residualCents,
    residualPolicy: row.residualPolicy
      ? residualPolicySchema.parse(row.residualPolicy)
      : null,
  };
}

export function toOrder(row: OrderRow): Order {
  return {
    id: row.id,
    intentId: row.intentId,
    iolOrderNumber: row.iolOrderNumber?.toString() ?? null,
    symbol: row.symbol,
    market: row.market,
    quantity: row.quantity,
    limitPriceCents: row.limitPriceCents,
    filledQuantity: row.filledQuantity,
    avgPriceCents: row.avgPriceCents,
    feesCents: row.feesCents,
    earmarkCents: row.earmarkCents,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toTransaction(
  row: TransactionRow,
  merchant: { id: string; name: string },
  intents: IntentRow[],
): Transaction {
  return {
    id: row.id,
    cardId: row.cardId,
    merchant,
    amountCents: row.amountCents,
    roundedCents: row.roundedCents,
    roundupCents: row.roundupCents,
    fixedCents: row.fixedCents,
    carryInCents: row.carryInCents,
    investableCents: row.investableCents,
    status: row.status,
    declineReason: row.declineReason,
    shortfallCents: row.shortfallCents,
    createdAt: row.createdAt.toISOString(),
    intents: intents.map(toIntent),
  };
}

export function toTransactionDetail(
  row: TransactionRow,
  merchant: { id: string; name: string },
  intents: IntentRow[],
  orderRows: OrderRow[],
): TransactionDetail {
  return {
    ...toTransaction(row, merchant, intents),
    fundingBreakdown: row.fundingBreakdown
      ? fundingBreakdownSchema.parse(row.fundingBreakdown)
      : null,
    strategySnapshot: row.strategySnapshot
      ? strategySnapshotSchema.parse(row.strategySnapshot)
      : null,
    orders: orderRows.map(toOrder),
  };
}
