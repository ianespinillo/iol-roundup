"use client";

import type { TransactionDetail } from "@iol-roundup/shared";
import type { ReactNode } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useTransaction } from "@/lib/api/hooks";
import { effectiveWeights } from "@/lib/graph-edit";
import {
  DECLINE_REASON_LABELS,
  DESTINATION_MODE_LABELS,
  formatDateTime,
  INTENT_REASON_LABELS,
  INTENT_STATUS_LABELS,
  ORDER_STATUS_LABELS,
  residualLabel,
  ROUNDING_LEVEL_LABELS,
} from "@/lib/labels";
import { formatCents } from "@/lib/money";
import { Data, ErrorNote, Loading, Page } from "./feedback";
import { StatusBadge } from "./status-badge";

export function TransactionTrace({ id }: { id: string }) {
  const transaction = useTransaction(id);
  if (transaction.isError) return <ErrorNote error={transaction.error} />;
  if (!transaction.data) return <Loading />;
  return <Trace data={transaction.data} />;
}

function Step({ title, children }: { title: string; children: ReactNode }) {
  return (
    <li className="relative">
      <span
        aria-hidden
        className="absolute -left-[1.85rem] top-5 size-2.5 rounded-full bg-clay ring-4 ring-background"
      />
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">{title}</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">{children}</CardContent>
      </Card>
    </li>
  );
}

function Grid({ children }: { children: ReactNode }) {
  return <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">{children}</dl>;
}

function Trace({ data }: { data: TransactionDetail }) {
  const { fundingBreakdown: funding, strategySnapshot: snapshot, orders, intents } = data;
  const declined = data.status === "DECLINED";
  const cancelled = data.status === "INVESTMENT_CANCELLED";

  return (
    <Page
      title={`Traza de ${data.merchant.name}`}
      description="Cómo se armó la compra, el redondeo y la orden en IOL."
      actions={<StatusBadge status={data.status} />}
    >
      <ol className="flex flex-col gap-4 border-l border-border pl-6">
        <Step title="1. Compra">
          <Grid>
            <Data label="Fecha">{formatDateTime(data.createdAt)}</Data>
            <Data label="Comercio">{data.merchant.name}</Data>
            <Data label="Gasto">{formatCents(data.amountCents)}</Data>
            <Data label="Resultado">
              {data.declineReason
                ? DECLINE_REASON_LABELS[data.declineReason]
                : declined
                  ? "Rechazada"
                  : "Aprobada"}
            </Data>
          </Grid>
        </Step>
        {!declined && (
          <>
            <Step title="2. Redondeo">
              <Grid>
                <Data label="Gasto redondeado">{formatCents(data.roundedCents)}</Data>
                <Data label="Redondeo">{formatCents(data.roundupCents)}</Data>
                <Data label="Monto fijo">{formatCents(data.fixedCents)}</Data>
                <Data label="A invertir">{formatCents(data.investableCents)}</Data>
                {data.carryInCents > 0n && (
                  <Data label="Saldo de compras anteriores">{formatCents(data.carryInCents)}</Data>
                )}
              </Grid>
            </Step>

            <Step title="3. Cobertura">
              {!funding && <p>Sin información de cobertura.</p>}
              {funding && cancelled && (
                <>
                  <p className="text-destructive">
                    Inversión cancelada: faltaron {formatCents(funding.shortfallCents)}.
                  </p>
                  <Grid>
                    <Data label="Se necesitaba">{formatCents(funding.requiredCents)}</Data>
                    <Data label="Disponible en ese momento">
                      {formatCents(funding.balancesBefore.spendableCents)}
                    </Data>
                    <Data label="Para la próxima compra">
                      {formatCents(funding.balancesBefore.carryOverCents)}
                    </Data>
                    <Data label="Para invertir sin asignar">
                      {formatCents(funding.balancesBefore.investableFreeCents)}
                    </Data>
                  </Grid>
                </>
              )}
              {funding && !cancelled && (
                <Grid>
                  <Data label="Requerido">{formatCents(funding.requiredCents)}</Data>
                  {(funding.iolCents ?? 0n) > 0n && (
                    <Data label="Desde IOL">{formatCents(funding.iolCents!)}</Data>
                  )}
                  <Data label="Desde disponible">{formatCents(funding.spendableCents)}</Data>
                  <Data label="Desde próxima compra">{formatCents(funding.carryOverCents)}</Data>
                  <Data label="Desde saldo para invertir">{formatCents(funding.investableCents)}</Data>
                  <Data label="Saldo anterior sumado">{formatCents(funding.carryInCents)}</Data>
                </Grid>
              )}
            </Step>

            <Step title="4. Destino">
              {snapshot && (
                <p className="text-muted-foreground">
                  Modo: {DESTINATION_MODE_LABELS[snapshot.strategy.destinationMode]}
                </p>
              )}
              {intents.length === 0 && <p>No se generaron inversiones.</p>}
              {intents.map((intent) => (
                <p key={intent.id} className="flex flex-wrap items-center gap-x-3 text-sm">
                  <span className="fig font-medium text-ink">{intent.symbol}</span>
                  <span className="fig text-muted-foreground">{formatCents(intent.amountCents)}</span>
                  <span className="text-muted-foreground">
                    Regla: {INTENT_REASON_LABELS[intent.reason]}
                  </span>
                  <span className="text-muted-foreground">{INTENT_STATUS_LABELS[intent.status]}</span>
                </p>
              ))}
            </Step>

            <Step title="5. Orden IOL">
              {orders.length === 0 && <p>Todavía no hay órdenes.</p>}
              {orders.map((order) => (
                <Grid key={order.id}>
                  <Data label="Número">{order.iolOrderNumber ?? "Sin número"}</Data>
                  <Data label="Símbolo">{order.symbol}</Data>
                  <Data label="Cantidad">{order.quantity}</Data>
                  <Data label="Precio límite">{formatCents(order.limitPriceCents)}</Data>
                  <Data label="Estado">{ORDER_STATUS_LABELS[order.status]}</Data>
                  <Data label="Comisión">{formatCents(order.feesCents)}</Data>
                  {order.earmarkCents > 0n && (
                    <Data label="Usó saldo reservado">{formatCents(order.earmarkCents)}</Data>
                  )}
                </Grid>
              ))}
            </Step>

            <Step title="6. Acreditación">
              {orders.every((order) => order.filledQuantity === 0) && <p>Sin nominales acreditados.</p>}
              {orders
                .filter((order) => order.filledQuantity > 0)
                .map((order) => (
                  <p key={order.id}>
                    {order.filledQuantity} nominales de {order.symbol}
                    {order.avgPriceCents !== null && ` a ${formatCents(order.avgPriceCents)}`}
                  </p>
                ))}
            </Step>

            <Step title="7. Saldo restante">
              {intents.every((intent) => intent.residualCents === null) && (
                <p>Todavía no se calculó.</p>
              )}
              {intents.map(
                (intent) =>
                  intent.residualCents !== null && (
                    <p key={intent.id}>
                      {intent.symbol}: {formatCents(intent.residualCents)}
                      {intent.residualPolicy && ` → ${residualLabel(intent.residualPolicy)}`}
                    </p>
                  ),
              )}
            </Step>
          </>
        )}
      </ol>

      {snapshot && (
        <Card>
          <CardHeader>
            <CardTitle>Estrategia usada</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Grid>
              <Data label="Redondeo">{ROUNDING_LEVEL_LABELS[snapshot.strategy.roundingLevel]}</Data>
              <Data label="Monto fijo">{formatCents(snapshot.strategy.fixedAmountCents)}</Data>
              <Data label="Modo">{DESTINATION_MODE_LABELS[snapshot.strategy.destinationMode]}</Data>
              {snapshot.strategy.destinationMode === "MERCHANT_PERCENT" && (
                <Data label="Al comercio">{snapshot.strategy.merchantPercent} %</Data>
              )}
              <Data label="ETF por defecto">{snapshot.strategy.defaultSymbol}</Data>
              <Data label="Saldo restante sin ruta">
                {residualLabel(snapshot.strategy.fallbackResidual)}
              </Data>
              <Data label="Ruta">
                {snapshot.route
                  ? `${snapshot.route.name} (versión ${snapshot.route.version})`
                  : "Sin ruta"}
              </Data>
              {snapshot.route && (
                <Data label="Saldo restante de la ruta">{residualLabel(snapshot.route.residual)}</Data>
              )}
            </Grid>
            {snapshot.route && (
              <p className="text-sm text-muted-foreground">
                {effectiveWeights(snapshot.route.graph)
                  .map((leaf) => `${leaf.symbol} ${leaf.weight}`)
                  .join(", ")}
              </p>
            )}
          </CardContent>
        </Card>
      )}
    </Page>
  );
}
