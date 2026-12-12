/*
 * The only code that sends an order to IOL, with real money. Request and
 * response shapes come from the public specification at
 * https://api.invertironline.com/v2/swagger. That specification gives a buy
 * answer only `ok` and `messages`: the field with the order number is not
 * documented, so an answer without a recognisable one counts as unknown.
 */
import { type IolClient, IolError } from '../iol/iol-client.js';
import type { InstrumentQuote } from '../market/quote-provider.js';
import type {
  Broker,
  ExecutionReport,
  OrderRequest,
  Placement,
  WorkingOrder,
} from './broker.js';
import { estimatedFee } from './pricing.js';

const TIMEOUT_MS = 10_000;
/** Settlement in 24 hours, the usual term of BYMA equities. */
const TERM = 't1';
/** Statuses that mean IOL refused the request without placing anything. */
const REFUSED = new Set([400, 401, 403, 404, 422, 429]);
const WORKING_STATES = new Set([
  'iniciada',
  'en_Proceso',
  'parcialmente_Terminada',
  'pendiente_Cancelacion',
  'parcialmente_Terminada_Con_Pedido_Cancelacion',
  'en_Modificacion',
]);
const CANCELLED_STATES = new Set(['cancelada', 'cancelada_Por_Vencimiento_Validez']);
const STORED_CHARS = 2_000;

interface Operation {
  numero?: unknown;
  simbolo?: unknown;
  estadoActual?: unknown;
  operaciones?: { cantidad?: unknown; precio?: unknown }[] | null;
  aranceles?: { neto?: unknown; iva?: unknown }[] | null;
  arancelesARS?: unknown;
}

/** Cents become a JSON number only here, where IOL asks for one. */
const toPrice = (cents: bigint) => Number(cents) / 100;

const toCents = (value: unknown): bigint =>
  typeof value === 'number' && Number.isFinite(value) && value > 0
    ? BigInt(value.toFixed(2).replace('.', ''))
    : 0n;

const argentinaDate = (ms: number) =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Buenos_Aires',
  }).format(ms);

function orderNumber(value: unknown): bigint | undefined {
  const text = typeof value === 'number' || typeof value === 'string' ? `${value}` : '';
  return /^[1-9]\d{0,17}$/.test(text) ? BigInt(text) : undefined;
}

interface BuyReply {
  ok?: unknown;
  numeroOperacion?: unknown;
  numero?: unknown;
}

/** `null` when the body is not a JSON object. */
function parseReply(text: string): BuyReply | null {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

export class IolBroker implements Broker {
  readonly pollSeconds = 30;
  readonly external = true;

  constructor(
    private readonly client: IolClient,
    private readonly options: { readonly maxOrderCents: bigint },
    private readonly fetcher: typeof fetch = fetch,
    private readonly now: () => number = Date.now,
  ) {}

  /** Sends at most one POST, and never a second one. */
  async place(order: OrderRequest, quote: InstrumentQuote): Promise<Placement> {
    const notSent = (outcome: 'failed' | 'rejected', reason: string): Placement => ({
      outcome,
      raw: { mode: 'iol', sent: false, reason },
    });
    if (quote.instrumentType === 'FCI') {
      return notSent('failed', 'fund subscriptions are not supported');
    }
    const notional = BigInt(order.quantity) * order.limitPriceCents;
    if (notional > this.options.maxOrderCents) {
      return notSent(
        'failed',
        `${notional} cents is above IOL_MAX_ORDER_CENTS (${this.options.maxOrderCents})`,
      );
    }
    let token: string;
    try {
      token = await this.client.token();
    } catch (error) {
      return notSent('rejected', error instanceof IolError ? error.message : 'IOL login failed');
    }
    const request = {
      mercado: order.market,
      simbolo: order.symbol,
      cantidad: order.quantity,
      precio: toPrice(order.limitPriceCents),
      plazo: TERM,
      validez: `${argentinaDate(this.now())}T17:00:00`,
      tipoOrden: 'precioLimite',
    };
    const raw: Record<string, unknown> = {
      mode: 'iol',
      instrumentType: quote.instrumentType,
      request,
    };
    let status: number;
    let text: string;
    try {
      const response = await this.fetcher(this.client.url('/api/v2/operar/Comprar'), {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(request),
        // A redirect must not post the order a second time.
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      status = response.status;
      text = this.client.redact(await response.text()).slice(0, STORED_CHARS);
    } catch (error) {
      const name = error instanceof Error ? error.name : 'Error';
      return { outcome: 'unknown', raw: { ...raw, error: name } };
    }
    const body = parseReply(text);
    const answered = { ...raw, httpStatus: status, response: body ?? text };
    if (REFUSED.has(status)) {
      if (status === 401) this.client.forget();
      return { outcome: 'failed', raw: answered };
    }
    const number = orderNumber(body?.numeroOperacion ?? body?.numero);
    if (status >= 200 && status < 300 && body && body.ok !== false && number) {
      return { outcome: 'accepted', orderNumber: number, raw: answered };
    }
    return { outcome: 'unknown', raw: answered };
  }

  /** Throws when the answer cannot be trusted to move money. */
  async status(order: WorkingOrder): Promise<ExecutionReport> {
    const number = order.iolOrderNumber;
    if (number === null) throw new IolError('the order has no IOL number');
    const response = await this.client.read(`/api/v2/operaciones/${number}`);
    if (!response.ok) {
      throw new IolError(`IOL operation answered HTTP ${response.status}`);
    }
    const body = (await response.json()) as Operation;
    if (
      orderNumber(body.numero) !== number ||
      (typeof body.simbolo === 'string' && body.simbolo !== order.symbol)
    ) {
      throw new IolError(`IOL answered about another operation than ${number}`);
    }

    let quantity = 0;
    let notional = 0n;
    for (const fill of body.operaciones ?? []) {
      const units = fill.cantidad;
      const price = toCents(fill.precio);
      if (typeof units !== 'number' || !Number.isInteger(units) || units <= 0 || !price) {
        throw new IolError(`operation ${number} has an unreadable fill`);
      }
      quantity += units;
      notional += BigInt(units) * price;
    }
    if (quantity > order.quantity) {
      throw new IolError(`operation ${number} bought more than was ordered`);
    }
    // Rounded up to the cent, so the cost is never understated.
    const avgPriceCents =
      quantity > 0 ? (notional + BigInt(quantity) - 1n) / BigInt(quantity) : null;

    const state = String(body.estadoActual);
    let status: ExecutionReport['status'];
    if (state === 'terminada' && quantity > 0) status = 'FILLED';
    else if (CANCELLED_STATES.has(state)) status = 'CANCELLED';
    else if (WORKING_STATES.has(state)) status = quantity > 0 ? 'PARTIAL' : 'WORKING';
    else throw new IolError(`operation ${number} is in state ${state} with ${quantity} units`);

    return {
      status,
      filledQuantity: quantity,
      avgPriceCents,
      feesCents: avgPriceCents
        ? this.fees(body, order, BigInt(quantity) * avgPriceCents)
        : 0n,
      raw: { mode: 'iol', operation: body },
    };
  }

  /** What IOL charged; the estimate only when it reports nothing. */
  private fees(body: Operation, order: WorkingOrder, cost: bigint): bigint {
    const total = toCents(body.arancelesARS);
    if (total) return total;
    const itemised = (body.aranceles ?? []).reduce(
      (sum, item) => sum + toCents(item.neto) + toCents(item.iva),
      0n,
    );
    if (itemised) return itemised;
    const { placement } = order.rawResponse as {
      placement: { instrumentType: InstrumentQuote['instrumentType'] };
    };
    return estimatedFee(cost, placement.instrumentType);
  }
}
