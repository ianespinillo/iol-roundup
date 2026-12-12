/** Spanish labels for API enums, plus date formatting. */
import type {
  DeclineReason,
  DestinationMode,
  IntentReason,
  IntentStatus,
  OrderStatus,
  ResidualPolicy,
  RoundingLevel,
  TransactionStatus,
} from '@iol-roundup/shared';

export const TRANSACTION_STATUS_LABELS: Record<TransactionStatus, string> = {
  AUTHORIZED: 'Autorizada',
  ROUNDED: 'Redondeada',
  ALLOCATED: 'Asignada',
  EXECUTING: 'En ejecución',
  SETTLED: 'Liquidada',
  PARTIALLY_SETTLED: 'Liquidada parcialmente',
  FAILED: 'Fallida',
  INVESTMENT_CANCELLED: 'Inversión cancelada',
  DECLINED: 'Rechazada',
};

export const DECLINE_REASON_LABELS: Record<DeclineReason, string> = {
  INSUFFICIENT_FUNDS: 'Saldo insuficiente',
  CARD_FROZEN: 'Tarjeta congelada',
  CARD_CANCELLED: 'Tarjeta dada de baja',
  DAILY_LIMIT: 'Límite diario superado',
};

export const INTENT_REASON_LABELS: Record<IntentReason, string> = {
  MERCHANT: 'Instrumento del comercio',
  ROUTE_NODE: 'Nodo de la ruta',
  DEFAULT_ETF: 'ETF por defecto',
  EARMARK: 'Saldo reservado',
};

export const INTENT_STATUS_LABELS: Record<IntentStatus, string> = {
  PENDING: 'Pendiente',
  ORDERED: 'Con orden',
  RESIDUAL: 'Solo saldo restante',
  DONE: 'Completada',
  FAILED: 'Fallida',
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  QUEUED_MARKET_CLOSED: 'En cola (mercado cerrado)',
  SENT: 'Enviada',
  PARTIAL: 'Parcial',
  FILLED: 'Ejecutada',
  REJECTED: 'Rechazada',
  CANCELLED: 'Cancelada',
};

export const ROUNDING_LEVEL_LABELS: Record<RoundingLevel, string> = {
  NONE: 'Sin redondeo',
  PESO: 'Al peso',
  DECENA: 'A la decena',
  CENTENA: 'A la centena',
  MIL: 'Al millar',
};

export const DESTINATION_MODE_LABELS: Record<DestinationMode, string> = {
  MERCHANT_FIRST: 'Primero el comercio',
  ROUTE_ONLY: 'Solo mi ruta',
  MERCHANT_PERCENT: 'Porcentaje al comercio',
};

export function residualLabel(policy: ResidualPolicy): string {
  return policy.mode === 'TARGET'
    ? `Comprar ${policy.symbol}`
    : 'Usar en la próxima compra';
}

const dateTime = new Intl.DateTimeFormat('es-AR', {
  dateStyle: 'short',
  timeStyle: 'short',
});

export function formatDateTime(iso: string): string {
  return dateTime.format(new Date(iso));
}
