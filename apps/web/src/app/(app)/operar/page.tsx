"use client";

import type { TradingAsset, TradingOrderInput, TradingOrderResult } from "@iol-roundup/shared";
import Link from "next/link";
import { useState } from "react";
import { Data, ErrorNote, Loading, Page } from "@/components/feedback";
import { SelectField, TextField } from "@/components/fields";
import { IolAccountBalances } from "@/components/iol-account";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  useCancelOrder,
  usePlaceOrder,
  useTradingAsset,
  useTradingAssets,
  useTradingConfig,
  useTradingEstimate,
  useTradingOrderStatus,
  useTradingPanels,
  useTradingQuote,
  useTradingTypes,
} from "@/lib/api/hooks";
import { formatDateTime } from "@/lib/labels";
import {
  centsToInput,
  formatCents,
  formatUsdCents,
  parsePesos,
} from "@/lib/money";

type Market = "BCBA" | "NYSE" | "NASDAQ";
type Country = "AR" | "US";

const COUNTRY_ITEMS = [
  { value: "AR", label: "Argentina" },
  { value: "US", label: "Estados Unidos" },
];
const TERM_ITEMS = [
  { value: "T0", label: "T0 (contado)" },
  { value: "T1", label: "T1 (24 h)" },
];
const SIDE_ITEMS = [
  { value: "buy", label: "Comprar" },
  { value: "sell", label: "Vender" },
];
const TYPE_ITEMS = [
  { value: "limit", label: "Límite" },
  { value: "market", label: "Mercado" },
];
const MODE_ITEMS = [
  { value: "quantity", label: "Cantidad" },
  { value: "notional", label: "Monto" },
];
const SETTLEMENT_ITEMS = [
  { value: "T0", label: "T0" },
  { value: "T1", label: "T1" },
  { value: "T2", label: "T2" },
];
const MARKET_ITEMS = [
  { value: "BCBA", label: "BCBA" },
  { value: "NYSE", label: "NYSE" },
  { value: "NASDAQ", label: "NASDAQ" },
];
const CURRENCY_ITEMS = [
  { value: "all", label: "Todas" },
  { value: "ARS", label: "ARS" },
  { value: "USD", label: "USD" },
];

/** The screener fails on these types for this account, so they are hidden. */
const WORKING_TYPES: Record<Country, string[]> = {
  AR: ["acciones", "cedears", "etfs", "opciones", "bonos", "obligaciones_negociables"],
  US: ["adrs"],
};

const money = (cents: bigint, currency: string) =>
  currency === "USD" ? formatUsdCents(cents) : formatCents(cents);

const today = () =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
  }).format(new Date());

export default function TradingPage() {
  const config = useTradingConfig();
  const [country, setCountry] = useState<Country>("AR");
  const [type, setType] = useState("acciones");
  const [panel, setPanel] = useState("");
  const [term, setTerm] = useState<"T0" | "T1">("T0");
  const [search, setSearch] = useState("");
  const [currency, setCurrency] = useState("all");
  const [selected, setSelected] = useState<{ symbol: string; market: Market } | null>(null);
  const [ticker, setTicker] = useState("");
  const [tickerMarket, setTickerMarket] = useState<Market>("BCBA");

  const types = useTradingTypes(country);
  const allowedTypes = WORKING_TYPES[country];
  const typeItems = (types.data?.items ?? []).filter(
    (item) => allowedTypes.length === 0 || allowedTypes.includes(item.id),
  );
  const effectiveType = typeItems.some((item) => item.id === type)
    ? type
    : (typeItems[0]?.id ?? "");
  const panels = useTradingPanels(country, effectiveType);
  const panelItems = panels.data?.items ?? [];
  const effectivePanel = panelItems.some((item) => item.id === panel)
    ? panel
    : (panelItems[0]?.id ?? "");
  const assets = useTradingAssets({
    country,
    type: effectiveType,
    panel: effectivePanel,
    term,
  });

  const filtered = (assets.data?.items ?? []).filter((asset) => {
    const haystack = `${asset.symbol} ${asset.name}`.toLowerCase();
    const matchesSearch = !search || haystack.includes(search.toLowerCase());
    const matchesCurrency = currency === "all" || asset.currency === currency;
    return matchesSearch && matchesCurrency;
  });

  const pickTicker = () => {
    const symbol = ticker.trim().toUpperCase();
    if (symbol) setSelected({ symbol, market: tickerMarket });
  };

  return (
    <Page title="Operar">
      <p className="text-sm text-muted-foreground">
        Compra y venta real en tu cuenta IOL. Elegí el activo, revisá el costo y confirmá.
      </p>
      <IolAccountBalances />
      {config.isError && <ErrorNote error={config.error} />}
      {config.data && !config.data.enabled && (
        <p
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm"
        >
          Las órdenes están desactivadas: {config.data.reason}. Podés consultar precios y
          estimar costos; para operar hace falta `EXECUTION_MODE=iol-sim`,
          `IOL_SEND_ORDERS=true` y las credenciales de IOL.
        </p>
      )}
      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Buscar activo</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <div className="flex flex-wrap items-end gap-2">
              <SelectField
                label="País"
                items={COUNTRY_ITEMS}
                value={country}
                onChange={(value) => {
                  const next = value as Country;
                  setCountry(next);
                  setSelected(null);
                  setTickerMarket(next === "AR" ? "BCBA" : "NASDAQ");
                }}
              />
              <SelectField
                label="Tipo"
                items={typeItems.map((item) => ({ value: item.id, label: item.name }))}
                value={effectiveType}
                onChange={(value) => {
                  setType(value);
                  setPanel("");
                }}
              />
              <SelectField
                label="Panel"
                items={panelItems.map((item) => ({
                  value: item.id,
                  label: item.name,
                }))}
                value={effectivePanel}
                onChange={setPanel}
              />
              <SelectField
                label="Plazo"
                items={TERM_ITEMS}
                value={term}
                onChange={(value) => setTerm(value as "T0" | "T1")}
              />
              <SelectField
                label="Moneda"
                items={CURRENCY_ITEMS}
                value={currency}
                onChange={setCurrency}
              />
              <TextField
                label="Buscar"
                placeholder="Ticker o nombre"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>

            <form
              className="flex flex-wrap items-end gap-2 rounded-md border p-2"
              onSubmit={(event) => {
                event.preventDefault();
                pickTicker();
              }}
            >
              <TextField
                label="Ticker directo"
                placeholder="AAPL"
                value={ticker}
                onChange={(event) => setTicker(event.target.value)}
              />
              <SelectField
                label="Mercado"
                items={MARKET_ITEMS}
                value={tickerMarket}
                onChange={(value) => setTickerMarket(value as Market)}
              />
              <Button type="submit" variant="outline">
                Buscar ticker
              </Button>
              {country === "US" && (
                <p className="w-full text-xs text-muted-foreground">
                  En EE.UU. se listan ADRs; para otra acción escribí el ticker (ej. AAPL) y
                  elegí NASDAQ.
                </p>
              )}
            </form>

            {types.isError && <ErrorNote error={types.error} />}
            {panels.isError && <ErrorNote error={panels.error} />}
            {assets.isError && <ErrorNote error={assets.error} />}
            {assets.isPending && <Loading />}
            {assets.data && (
              <>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Símbolo</TableHead>
                      <TableHead>Nombre</TableHead>
                      <TableHead>Moneda</TableHead>
                      <TableHead>Último</TableHead>
                      <TableHead>Compra</TableHead>
                      <TableHead>Venta</TableHead>
                      <TableHead>Variación</TableHead>
                      <TableHead />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {filtered.slice(0, 50).map((asset) => (
                      <Row
                        key={`${asset.market}:${asset.symbol}`}
                        asset={asset}
                        onSelect={() =>
                          setSelected({ symbol: asset.symbol, market: asset.market })
                        }
                      />
                    ))}
                    {filtered.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={8}>No hay activos con ese filtro.</TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
                <p className="text-xs text-muted-foreground">
                  {filtered.length} activo{filtered.length === 1 ? "" : "s"}
                  {filtered.length > 50 ? " (se muestran 50)" : ""}.
                </p>
              </>
            )}
          </CardContent>
        </Card>

        <div>
          {selected ? (
            <TradePanel
              key={`${selected.market}:${selected.symbol}`}
              symbol={selected.symbol}
              market={selected.market}
              onClose={() => setSelected(null)}
            />
          ) : (
            <Card>
              <CardContent className="p-4 text-sm text-muted-foreground">
                Elegí un activo de la lista o buscá un ticker para armar la orden.
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </Page>
  );
}

function Row({ asset, onSelect }: { asset: TradingAsset; onSelect: () => void }) {
  return (
    <TableRow>
      <TableCell className="font-medium">{asset.symbol}</TableCell>
      <TableCell className="max-w-56 truncate">{asset.name}</TableCell>
      <TableCell>
        <Badge variant="secondary">{asset.currency}</Badge>
      </TableCell>
      <TableCell>{money(asset.lastCents, asset.currency)}</TableCell>
      <TableCell>{asset.bidCents === null ? "—" : money(asset.bidCents, asset.currency)}</TableCell>
      <TableCell>{asset.askCents === null ? "—" : money(asset.askCents, asset.currency)}</TableCell>
      <TableCell className={asset.changePercent < 0 ? "text-destructive" : undefined}>
        {asset.changePercent.toLocaleString("es-AR", { maximumFractionDigits: 2 })} %
      </TableCell>
      <TableCell>
        <Button size="sm" variant="outline" onClick={onSelect}>
          Elegir
        </Button>
      </TableCell>
    </TableRow>
  );
}

function TradePanel({
  symbol,
  market,
  onClose,
}: {
  symbol: string;
  market: Market;
  onClose: () => void;
}) {
  const config = useTradingConfig();
  const asset = useTradingAsset(market, symbol);
  const [term, setTerm] = useState<"T0" | "T1">("T0");
  const quote = useTradingQuote(market, symbol, term);
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [orderType, setOrderType] = useState<"limit" | "market">("limit");
  const [mode, setMode] = useState<"quantity" | "notional">("quantity");
  const [quantityOverride, setQuantityOverride] = useState<string | null>(null);
  const [notionalText, setNotionalText] = useState("");
  const [limitOverride, setLimitOverride] = useState<string | null>(null);
  const [settlementOverride, setSettlementOverride] = useState<
    "T0" | "T1" | "T2" | null
  >(null);
  const [dueDate, setDueDate] = useState(today());
  const [reviewed, setReviewed] = useState(false);
  const [key, setKey] = useState(() => crypto.randomUUID());
  const [result, setResult] = useState<TradingOrderResult | null>(null);
  const place = usePlaceOrder();

  const settlementTerm =
    settlementOverride ?? asset.data?.defaultSettlementTerm ?? "T1";
  const quantityText =
    quantityOverride ??
    (asset.data
      ? String(Math.max(asset.data.lotSize, asset.data.minimumQuantity || 0))
      : "");
  const limitText =
    limitOverride ?? (quote.data ? centsToInput(quote.data.lastCents) : "");

  const resetOrderState = () => {
    setReviewed(false);
    setResult(null);
    setKey(crypto.randomUUID());
  };

  const quantity = mode === "quantity" ? Number(quantityText.replace(",", ".")) : undefined;
  const notionalCents = mode === "notional" ? parsePesos(notionalText) : null;
  const limitPriceCents = orderType === "limit" ? parsePesos(limitText) : null;
  const lotOk =
    quantity !== undefined &&
    Number.isFinite(quantity) &&
    quantity > 0 &&
    asset.data !== undefined &&
    quantity % asset.data.lotSize === 0;
  const valid =
    mode === "quantity"
      ? lotOk
      : notionalCents !== null &&
        notionalCents > 0n &&
        (orderType === "market" ||
          (limitPriceCents !== null && limitPriceCents > 0n));

  const input: TradingOrderInput | null =
    asset.data && valid
      ? {
          symbol,
          market,
          side,
          orderType,
          ...(mode === "quantity" && quantity !== undefined ? { quantity } : {}),
          ...(mode === "notional" && notionalCents ? { notionalCents } : {}),
          ...(orderType === "limit" && limitPriceCents ? { limitPriceCents } : {}),
          settlementTerm,
          ...(dueDate ? { dueDate } : {}),
        }
      : null;

  const estimate = useTradingEstimate(reviewed ? input : null);
  const currency = asset.data?.currency ?? "ARS";

  const resetOrder = () => {
    setResult(null);
    setReviewed(false);
    setKey(crypto.randomUUID());
  };

  const submit = () => {
    if (!input || result) return;
    if (!reviewed) {
      setReviewed(true);
      return;
    }
    if (!config.data?.enabled) return;
    place.mutate({ input, key }, { onSuccess: (value) => setResult(value) });
  };

  return (
    <Card>
      <CardHeader className="flex flex-row items-start justify-between gap-2">
        <div>
          <CardTitle>
            {symbol} <span className="text-muted-foreground">· {market}</span>
          </CardTitle>
          {asset.data && (
            <p className="text-sm text-muted-foreground">
              {asset.data.name} · {asset.data.assetType} · moneda {asset.data.currency}
            </p>
          )}
        </div>
        <Button size="sm" variant="ghost" onClick={onClose}>
          Cerrar
        </Button>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {asset.isError && <ErrorNote error={asset.error} />}
        {asset.isPending && <Loading />}
        {asset.data && (
          <dl className="grid grid-cols-3 gap-2 text-sm">
            <Data label="Lote">{asset.data.lotSize}</Data>
            <Data label="Mínimo">{asset.data.minimumQuantity || asset.data.lotSize}</Data>
            <Data label="Plazo"> {asset.data.defaultSettlementTerm}</Data>
          </dl>
        )}
        <div className="flex flex-wrap items-end gap-2">
          <SelectField
            label="Operación"
            items={SIDE_ITEMS}
            value={side}
            onChange={(value) => {
              setSide(value as "buy" | "sell");
              resetOrderState();
            }}
          />
          <SelectField
            label="Tipo"
            items={TYPE_ITEMS}
            value={orderType}
            onChange={(value) => {
              setOrderType(value as "limit" | "market");
              resetOrderState();
            }}
          />
          <SelectField
            label="Cantidad o monto"
            items={MODE_ITEMS}
            value={mode}
            onChange={(value) => {
              setMode(value as "quantity" | "notional");
              resetOrderState();
            }}
          />
          <SelectField
            label="Plazo de precio"
            items={TERM_ITEMS}
            value={term}
            onChange={(value) => {
              setTerm(value as "T0" | "T1");
              resetOrderState();
            }}
          />
        </div>
        {quote.isError && <ErrorNote error={quote.error} />}
        {quote.data && (
          <p className="text-sm">
            Último: <strong>{money(quote.data.lastCents, quote.data.currency)}</strong> ·{" "}
            {formatDateTime(quote.data.asOf)}
          </p>
        )}
        {mode === "quantity" ? (
          <TextField
            label={`Cantidad (lote ${asset.data?.lotSize ?? 1})`}
            inputMode="decimal"
            value={quantityText}
            onChange={(event) => {
              setQuantityOverride(event.target.value);
              resetOrderState();
            }}
            error={
              quantityText && !lotOk
                ? `La cantidad debe ser múltiplo de ${asset.data?.lotSize ?? 1}.`
                : undefined
            }
          />
        ) : (
          <TextField
            label={`Monto (${currency})`}
            inputMode="decimal"
            value={notionalText}
            onChange={(event) => {
              setNotionalText(event.target.value);
              resetOrderState();
            }}
            error={
              notionalText && (notionalCents === null || notionalCents <= 0n)
                ? "Ingresá un monto válido."
                : undefined
            }
          />
        )}
        {orderType === "limit" && (
          <TextField
            label={`Precio límite (${currency})`}
            inputMode="decimal"
            value={limitText}
            onChange={(event) => {
              setLimitOverride(event.target.value);
              resetOrderState();
            }}
            error={
              limitText && (limitPriceCents === null || limitPriceCents <= 0n)
                ? "Ingresá un precio válido."
                : undefined
            }
          />
        )}
        <div className="flex flex-wrap items-end gap-2">
          <SelectField
            label="Liquidación"
            items={SETTLEMENT_ITEMS}
            value={settlementTerm}
            onChange={(value) => {
              setSettlementOverride(value as "T0" | "T1" | "T2");
              resetOrderState();
            }}
          />
          <TextField
            label="Vence"
            type="date"
            value={dueDate}
            onChange={(event) => {
              setDueDate(event.target.value);
              resetOrderState();
            }}
          />
        </div>

        {reviewed && (
          <Card className="bg-muted/40">
            <CardHeader>
              <CardTitle className="text-base">Revisar orden</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-2 text-sm">
              <p>
                {side === "buy" ? "Comprar" : "Vender"} {mode === "quantity" ? quantity : "por monto"}{" "}
                {symbol} en {market} · {orderType === "limit" ? "límite" : "mercado"} ·{" "}
                {settlementTerm}
              </p>
              {estimate.isError && <ErrorNote error={estimate.error} />}
              {estimate.isPending && <p>Calculando costo…</p>}
              {estimate.data && (
                <dl className="grid grid-cols-2 gap-2">
                  <Data label="Monto">{money(estimate.data.amountCents, estimate.data.currency)}</Data>
                  <Data label="Comisión">
                    {money(estimate.data.commissionCents, estimate.data.currency)}
                  </Data>
                  <Data label="IVA">{money(estimate.data.vatCents, estimate.data.currency)}</Data>
                  <Data label="Derechos">
                    {money(estimate.data.marketFeeCents, estimate.data.currency)}
                  </Data>
                  <Data label="Total estimado">
                    {money(
                      estimate.data.amountCents +
                        estimate.data.commissionCents +
                        estimate.data.vatCents +
                        estimate.data.marketFeeCents,
                      estimate.data.currency,
                    )}
                  </Data>
                </dl>
              )}
              <p className="text-xs text-muted-foreground">
                El monto final puede cambiar con el precio de ejecución.
              </p>
              <Button
                type="button"
                disabled={
                  !config.data?.enabled ||
                  place.isPending ||
                  estimate.isPending ||
                  estimate.isError ||
                  !estimate.data ||
                  result !== null
                }
                onClick={submit}
              >
                {place.isPending ? "Enviando…" : "Confirmar y enviar"}
              </Button>
              {!config.data?.enabled && (
                <p className="text-xs text-destructive">
                  Las órdenes están desactivadas en este entorno.
                </p>
              )}
            </CardContent>
          </Card>
        )}

        {!reviewed && (
          <Button
            type="button"
            disabled={!input || place.isPending || result !== null}
            onClick={submit}
          >
            Revisar orden
          </Button>
        )}

        {result && (
          <OrderResult result={result} currency={currency} onReset={resetOrder} />
        )}
        {place.isError && <ErrorNote error={place.error} />}
      </CardContent>
    </Card>
  );
}

function OrderResult({
  result,
  currency,
  onReset,
}: {
  result: TradingOrderResult;
  currency: string;
  onReset: () => void;
}) {
  if (result.outcome === "accepted" && result.orderId) {
    return (
      <Card role="status" className="border-emerald-500/40">
        <CardHeader>
          <CardTitle className="text-base">Orden enviada</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-sm">
          <p>
            Número de orden: <strong>{result.orderId}</strong>
          </p>
          {result.message && <p>{result.message}</p>}
          <OrderStatus orderId={result.orderId} currency={currency} />
          <Link href="/movimientos" className="underline">
            Ver los movimientos de la cuenta
          </Link>
          <Button type="button" variant="outline" onClick={onReset}>
            Nueva orden
          </Button>
        </CardContent>
      </Card>
    );
  }
  if (result.outcome === "unknown") {
    return (
      <Card role="alert" className="border-destructive/40">
        <CardHeader>
          <CardTitle className="text-base">No sabemos si la orden se envió</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-sm">
          <p>
            Revisá la cuenta de IOL antes de reintentar. No se reenvía sola.
          </p>
          <Button type="button" variant="outline" onClick={onReset}>
            Ya revisé IOL
          </Button>
        </CardContent>
      </Card>
    );
  }
  return (
    <Card role="status" className="border-destructive/40">
      <CardHeader>
        <CardTitle className="text-base">La orden no se envió</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2 text-sm">
        {result.message && <p>{result.message}</p>}
        <Button type="button" variant="outline" onClick={onReset}>
          Volver a intentar
        </Button>
      </CardContent>
    </Card>
  );
}

function OrderStatus({
  orderId,
  currency,
}: {
  orderId: string;
  currency: string;
}) {
  const status = useTradingOrderStatus(orderId);
  const cancel = useCancelOrder();
  if (status.isError) return <ErrorNote error={status.error} />;
  if (!status.data) return <p>Consultando estado…</p>;
  const label = {
    pending: "Pendiente",
    executed: "Ejecutada",
    cancelled: "Cancelada",
    rejected: "Rechazada",
    unknown: "Sin datos todavía",
  }[status.data.status];
  return (
    <div className="flex flex-col gap-1">
      <p>
        Estado: <strong>{label}</strong>
        {status.data.symbol ? ` · ${status.data.symbol}` : ""}
      </p>
      {status.data.executedQuantity > 0 && (
        <p>
          Ejecutado: {status.data.executedQuantity}
          {status.data.executedPriceCents !== null
            ? ` a ${money(status.data.executedPriceCents, currency)}`
            : ""}
        </p>
      )}
      <div className="flex gap-2">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => void status.refetch()}
        >
          Actualizar
        </Button>
        {status.data.status === "pending" && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={cancel.isPending}
            onClick={() => cancel.mutate(orderId)}
          >
            {cancel.isPending ? "Cancelando…" : "Cancelar orden"}
          </Button>
        )}
      </div>
      {cancel.isError && <ErrorNote error={cancel.error} />}
    </div>
  );
}
