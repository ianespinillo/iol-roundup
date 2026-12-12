/*
 * Manual buy/sell orders of the Operar screen. They leave from this module
 * (CLAUDE.md rule 4) and only when both switches are on. Nothing retries.
 */
import { Inject, Injectable, Logger } from '@nestjs/common';
import type {
  TradingCancel,
  TradingConfig,
  TradingOrderInput,
  TradingOrderResult,
  TradingOrderStatus,
} from '@iol-roundup/shared';
import { z } from 'zod';
import { ApiException } from '../common/api-exception.js';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import {
  type IolAccountClient,
  toCents,
  type RawAsset,
  type RawEstimate,
  type RawOperation,
  type RawOrderReply,
  type RawReply,
} from '../iol-account/iol-account-client.js';
import { IOL_ACCOUNT_CLIENT } from '../iol-account/iol-account.service.js';

/** Statuses that mean IOL refused the request without placing anything. */
const REFUSED = new Set([400, 401, 403, 404, 422, 429]);
const ORDER_ID = /^[A-Za-z0-9._-]{1,80}$/;
const STORED_CHARS = 2_000;

const txt = (value: unknown): string =>
  typeof value === 'string' || typeof value === 'number' ? `${value}` : '';

const num = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : 0;

/** Cents become a JSON number only where IOL asks for one. */
const money = (cents: bigint) => Number(cents) / 100;

const argentinaToday = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
  }).format(Date.now());

const DAY_MS = 86_400_000;
const dayMinus = (days: number) =>
  new Date(Date.now() - days * DAY_MS).toISOString().slice(0, 10);

@Injectable()
export class ManualTradingService {
  private readonly logger = new Logger(ManualTradingService.name);

  constructor(
    @Inject(APP_CONFIG) private readonly app: AppConfig,
    @Inject(IOL_ACCOUNT_CLIENT)
    private readonly client: IolAccountClient | null,
  ) {}

  config(): TradingConfig {
    const reason = this.disabledReason();
    return {
      enabled: reason === null,
      maxOrderCents: this.app.maxOrderCents,
      reason,
    };
  }

  /** Sends at most one order. The idempotency key is chosen by the client. */
  async place(
    input: TradingOrderInput,
    idempotencyKey: unknown,
  ): Promise<TradingOrderResult> {
    this.requireEnabled();
    const key = z.uuid().safeParse(idempotencyKey);
    if (!key.success) {
      throw new ApiException(
        400,
        'INVALID_IDEMPOTENCY_KEY',
        'Idempotency-Key must be a UUID',
      );
    }
    await this.assertCedear(input.symbol, input.market);
    const notionalCents = await this.notionalOf(input);
    if (notionalCents > this.app.maxOrderCents) {
      throw new ApiException(
        400,
        'ORDER_ABOVE_LIMIT',
        `The order is above IOL_MAX_ORDER_CENTS (${this.app.maxOrderCents} cents)`,
      );
    }
    const body = orderBody(input, input.dueDate ?? argentinaToday());
    let reply: RawReply;
    try {
      reply = await this.client!.placeOrder(body, key.data);
    } catch (error) {
      this.logger.warn(
        `manual order ${input.side} ${input.symbol} could not be confirmed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return {
        outcome: 'unknown',
        orderId: null,
        message: 'No se pudo confirmar si la orden se envió. Revisá IOL.',
      };
    }
    this.logger.log(
      `manual order ${input.side} ${input.symbol} ${input.market}: HTTP ${reply.status}`,
    );
    this.logger.debug(
      `manual order answer: ${JSON.stringify(reply.body).slice(0, STORED_CHARS)}`,
    );
    return classify(reply);
  }

  async cancel(orderId: string): Promise<TradingCancel> {
    this.requireEnabled();
    if (!ORDER_ID.test(orderId)) {
      throw new ApiException(400, 'INVALID_ORDER_ID', 'Invalid order id');
    }
    let reply: RawReply;
    try {
      reply = await this.client!.cancelOrder(orderId);
    } catch (error) {
      this.logger.warn(
        `manual cancel ${orderId} failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw new ApiException(502, 'IOL_UNAVAILABLE', 'IOL is unavailable');
    }
    if (reply.status >= 200 && reply.status < 300) return { cancelled: true };
    if ([400, 404, 409].includes(reply.status)) {
      throw new ApiException(
        409,
        'ORDER_NOT_CANCELLABLE',
        messageOf(reply) || 'The order cannot be cancelled',
      );
    }
    throw new ApiException(502, 'IOL_UNAVAILABLE', 'IOL is unavailable');
  }

  /** Reads the order, when it exists, from the account operations. */
  async status(orderId: string, days: number): Promise<TradingOrderStatus> {
    const client = this.requireClient();
    if (!ORDER_ID.test(orderId)) {
      throw new ApiException(400, 'INVALID_ORDER_ID', 'Invalid order id');
    }
    let operations: RawOperation[];
    try {
      operations = await client.operations({
        startDate: dayMinus(days),
        endDate: argentinaToday(),
        state: 'all',
        currency: 'all',
        country: 'all',
      });
    } catch (error) {
      this.logger.warn(
        `manual order status ${orderId} failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw new ApiException(502, 'IOL_UNAVAILABLE', 'IOL is unavailable');
    }
    const found = operations.find((operation) => txt(operation.order_id) === orderId);
    if (!found) {
      return {
        orderId,
        status: 'unknown',
        symbol: null,
        executedQuantity: 0,
        executedPriceCents: null,
        executedAmountCents: null,
      };
    }
    const price = toCents(found.executed?.price);
    return {
      orderId,
      status: statusOf(txt(found.status)),
      symbol: txt(found.symbol) || null,
      executedQuantity: num(found.executed?.qty),
      executedPriceCents: price,
      executedAmountCents: toCents(found.executed?.amount),
    };
  }

  /** The notional in cents, from the request or from an estimate. */
  private async notionalOf(input: TradingOrderInput): Promise<bigint> {
    if (input.notionalCents !== undefined) return input.notionalCents;
    const quantity = input.quantity ?? 0;
    if (input.orderType === 'limit' && input.limitPriceCents !== undefined) {
      return BigInt(Math.round(quantity * Number(input.limitPriceCents)));
    }
    // A market order has no price until IOL estimates it.
    const estimate = await this.client!.estimate(
      orderBody(input, input.dueDate ?? argentinaToday()),
    );
    return estimateCents(estimate);
  }

  /** The app buys CEDEARs in pesos; dollar stocks and ADRs are refused. */
  private async assertCedear(symbol: string, market: string): Promise<void> {
    let asset: RawAsset;
    try {
      asset = await this.client!.asset(symbol, market);
    } catch (error) {
      this.logger.warn(
        `asset ${symbol} could not be read: ${error instanceof Error ? error.message : String(error)}`,
      );
      throw new ApiException(502, 'IOL_UNAVAILABLE', 'IOL is unavailable');
    }
    const type = txt(asset.asset_type).toUpperCase();
    const currency = txt(asset.currency).toUpperCase();
    const inPesos =
      !currency ||
      currency.includes('ARS') ||
      currency.includes('PESO') ||
      currency === '1';
    if (!type.includes('CEDEAR') || !inPesos) {
      throw new ApiException(
        400,
        'ONLY_CEDEARS',
        'Solo se pueden operar CEDEARs en pesos',
      );
    }
  }

  private requireEnabled(): IolAccountClient {
    const reason = this.disabledReason();
    if (reason) {
      throw new ApiException(
        409,
        'TRADING_DISABLED',
        `Trading is disabled: ${reason}`,
      );
    }
    return this.client!;
  }

  private requireClient(): IolAccountClient {
    if (!this.client) {
      throw new ApiException(
        503,
        'IOL_NOT_CONFIGURED',
        'IOL account is not configured',
      );
    }
    return this.client;
  }

  private disabledReason(): string | null {
    if (!this.client) return 'IOL credentials are not configured';
    if (this.app.executionMode !== 'iol-sim') return 'EXECUTION_MODE is paper';
    if (!this.app.sendOrders) return 'IOL_SEND_ORDERS is not true';
    return null;
  }
}

function orderBody(input: TradingOrderInput, dueDate: string) {
  return {
    symbol: input.symbol,
    market_id: input.market,
    side: input.side,
    order_type: input.orderType,
    ...(input.quantity === undefined ? {} : { quantity: input.quantity }),
    ...(input.notionalCents === undefined
      ? {}
      : { notional: money(input.notionalCents) }),
    ...(input.orderType === 'limit' && input.limitPriceCents !== undefined
      ? { limit_price: money(input.limitPriceCents) }
      : {}),
    due_date: dueDate,
    settlement_term: input.settlementTerm,
  };
}

function messageOf(reply: RawReply): string {
  const body = reply.body as RawOrderReply | null;
  const messages = (body?.data?.messages ?? [])
    .map((item) => txt(item.message))
    .filter(Boolean);
  return messages.join(' · ') || txt(body?.error?.message);
}

function classify(reply: RawReply): TradingOrderResult {
  const body = reply.body as RawOrderReply | null;
  if (REFUSED.has(reply.status)) {
    return {
      outcome: 'failed',
      orderId: null,
      message: messageOf(reply) || `IOL rejected the order (HTTP ${reply.status})`,
    };
  }
  const orderId = txt(body?.data?.order_id);
  if (
    reply.status >= 200 &&
    reply.status < 300 &&
    body?.data?.successful_purchase === true &&
    orderId
  ) {
    return { outcome: 'accepted', orderId, message: messageOf(reply) || null };
  }
  if (reply.status >= 200 && reply.status < 300) {
    return {
      outcome: 'failed',
      orderId: null,
      message: messageOf(reply) || 'IOL did not accept the order',
    };
  }
  return {
    outcome: 'unknown',
    orderId: null,
    message: 'No se pudo confirmar si la orden se envió. Revisá IOL.',
  };
}

function statusOf(value: string): TradingOrderStatus['status'] {
  switch (value.toLowerCase()) {
    case 'completed':
    case 'executed':
    case 'finished':
      return 'executed';
    case 'pending':
    case 'in_progress':
      return 'pending';
    case 'cancelled':
      return 'cancelled';
    case 'rejected':
      return 'rejected';
    default:
      return 'unknown';
  }
}

export function estimateCents(estimate: RawEstimate): bigint {
  return toCents(estimate.amount?.value) ?? 0n;
}
