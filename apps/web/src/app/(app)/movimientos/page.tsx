"use client";

import {
  IOL_ACTIVITY_CURRENCIES,
  IOL_ACTIVITY_MOVEMENT_TYPES,
  IOL_ACTIVITY_STATES,
  TRANSACTION_STATUSES,
  type IolActivity,
  type TransactionStatus,
} from "@iol-roundup/shared";
import Link from "next/link";
import { useState } from "react";
import { ErrorNote, Loading, Page } from "@/components/feedback";
import { SelectField, TextField } from "@/components/fields";
import { StatusBadge } from "@/components/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useIolActivities, useMerchants, useTransactions } from "@/lib/api/hooks";
import {
  formatDateTime,
  TRANSACTION_STATUS_LABELS,
} from "@/lib/labels";
import { formatCents, formatUsdCents } from "@/lib/money";

const ALL = "all";
const PAGE_SIZE = 20;

/** A local calendar day as the instant it starts or ends. */
const dayBound = (day: string, time: string) =>
  day ? new Date(`${day}T${time}`).toISOString() : undefined;

const MOVEMENT_LABELS: Record<string, string> = {
  all: "Todos",
  deposit: "Depósito",
  extraction: "Extracción",
  debit: "Débito",
  credit: "Crédito",
  operation: "Operación",
  currency_buy: "Compra de moneda",
  currency_sell: "Venta de moneda",
};

const STATE_LABELS: Record<string, string> = {
  all: "Todos",
  completed: "Completado",
  pending: "Pendiente",
  cancelled: "Cancelado",
};

const CURRENCY_LABELS: Record<string, string> = {
  all: "Todas",
  ARS: "ARS",
  USD: "USD",
};

/** IOL sends English activity types; show the usual ones in Spanish. */
const TYPE_LABELS: Record<string, string> = {
  Deposit: "Depósito",
  Withdrawal: "Extracción",
  Debit: "Débito",
  Credit: "Crédito",
  Buy: "Compra",
  Sell: "Venta",
  "Rent Payment": "Pago de renta",
  "Dividend Payment": "Dividendo",
  "Mutual Fund (FCI) Subscription": "Suscripción FCI",
  "Mutual Fund (FCI) Redemption": "Rescate FCI",
  "Balance Remuneration": "Remuneración de saldo",
};

const STATUS_LABELS: Record<string, string> = {
  completed: "Completado",
  pending: "Pendiente",
  cancelled: "Cancelado",
};

const money = (cents: bigint, currency: string) =>
  currency === "USD" ? formatUsdCents(cents) : formatCents(cents);

const quantity = (value: number) =>
  value === 0 ? "—" : value.toLocaleString("es-AR", { maximumFractionDigits: 4 });

export default function MovementsPage() {
  return (
    <Page
      title="Movimientos"
      description="Las compras que generan redondeo y los movimientos reales de tu cuenta IOL."
    >
      <Tabs defaultValue="purchases">
        <TabsList>
          <TabsTrigger value="purchases">Compras</TabsTrigger>
          <TabsTrigger value="iol">Cuenta IOL</TabsTrigger>
        </TabsList>
        <TabsContent value="purchases">
          <Purchases />
        </TabsContent>
        <TabsContent value="iol">
          <IolActivities />
        </TabsContent>
      </Tabs>
    </Page>
  );
}

/** The card purchases, with their round-up and investment destination. */
function Purchases() {
  const merchants = useMerchants();
  const [filters, setFilters] = useState({
    from: "",
    to: "",
    status: ALL,
    merchantId: ALL,
    page: 1,
  });
  const set = (patch: Partial<typeof filters>) =>
    setFilters((current) => ({ ...current, page: 1, ...patch }));
  const list = useTransactions({
    page: filters.page,
    pageSize: PAGE_SIZE,
    status: filters.status === ALL ? undefined : filters.status,
    merchantId: filters.merchantId === ALL ? undefined : filters.merchantId,
    from: dayBound(filters.from, "00:00:00"),
    to: dayBound(filters.to, "23:59:59.999"),
  });
  const pages = Math.max(1, Math.ceil((list.data?.total ?? 0) / PAGE_SIZE));

  return (
    <>
      <p className="text-sm text-muted-foreground">
        Compras hechas con la tarjeta y el redondeo que generó cada una.
      </p>
      <div className="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-card p-4">
        <TextField
          label="Desde"
          type="date"
          value={filters.from}
          onChange={(event) => set({ from: event.target.value })}
        />
        <TextField
          label="Hasta"
          type="date"
          value={filters.to}
          onChange={(event) => set({ to: event.target.value })}
        />
        <SelectField
          label="Estado"
          items={[
            { value: ALL, label: "Todos" },
            ...TRANSACTION_STATUSES.map((status: TransactionStatus) => ({
              value: status as string,
              label: TRANSACTION_STATUS_LABELS[status],
            })),
          ]}
          value={filters.status}
          onChange={(status) => set({ status })}
        />
        <SelectField
          label="Comercio"
          items={[
            { value: ALL, label: "Todos" },
            ...(merchants.data?.items ?? []).map((merchant) => ({
              value: merchant.id,
              label: merchant.name,
            })),
          ]}
          value={filters.merchantId}
          onChange={(merchantId) => set({ merchantId })}
        />
      </div>

      {merchants.isError && <ErrorNote error={merchants.error} />}
      {list.isError && <ErrorNote error={list.error} />}
      {list.isPending && <Loading />}
      {list.data && (
        <>
          <div className="overflow-hidden rounded-lg border border-border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Comercio</TableHead>
                  <TableHead>Gasto</TableHead>
                  <TableHead>Redondeo</TableHead>
                  <TableHead>Monto fijo</TableHead>
                  <TableHead>A invertir</TableHead>
                  <TableHead>Destino</TableHead>
                  <TableHead>Estado</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.data.items.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell>
                      <Link
                        href={`/movimientos/${item.id}`}
                        className="font-medium text-clay-deep underline underline-offset-4 hover:text-ink"
                      >
                        {formatDateTime(item.createdAt)}
                      </Link>
                    </TableCell>
                    <TableCell>{item.merchant.name}</TableCell>
                    <TableCell className="fig">{formatCents(item.amountCents)}</TableCell>
                    <TableCell className="fig">{formatCents(item.roundupCents)}</TableCell>
                    <TableCell className="fig">{formatCents(item.fixedCents)}</TableCell>
                    <TableCell className="fig font-medium">{formatCents(item.investableCents)}</TableCell>
                    <TableCell>
                      {item.intents.map((intent) => intent.symbol).join(", ") || "—"}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={item.status} />
                    </TableCell>
                  </TableRow>
                ))}
                {list.data.items.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={8}>No hay compras.</TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <Button
              variant="outline"
              size="sm"
              disabled={filters.page <= 1}
              onClick={() => set({ page: filters.page - 1 })}
            >
              Anterior
            </Button>
            <span className="text-muted-foreground">
              Página {filters.page} de {pages}
            </span>
            <Button
              variant="outline"
              size="sm"
              disabled={filters.page >= pages}
              onClick={() => set({ page: filters.page + 1 })}
            >
              Siguiente
            </Button>
          </div>
        </>
      )}
    </>
  );
}

function IolActivities() {
  const [filters, setFilters] = useState({
    from: "",
    to: "",
    movementType: ALL,
    state: ALL,
    currency: ALL,
  });
  const set = (patch: Partial<typeof filters>) =>
    setFilters((current) => ({ ...current, ...patch }));
  const list = useIolActivities({
    from: filters.from || undefined,
    to: filters.to || undefined,
    movementType: filters.movementType,
    state: filters.state,
    currency: filters.currency,
  });

  return (
    <>
      <p className="text-sm text-muted-foreground">
        Movimientos reales de tu cuenta IOL (por defecto, últimos 30 días).
      </p>
      <div className="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-card p-4">
        <TextField
          label="Desde"
          type="date"
          value={filters.from}
          onChange={(event) => set({ from: event.target.value })}
        />
        <TextField
          label="Hasta"
          type="date"
          value={filters.to}
          onChange={(event) => set({ to: event.target.value })}
        />
        <SelectField
          label="Tipo"
          items={IOL_ACTIVITY_MOVEMENT_TYPES.map((value) => ({
            value,
            label: MOVEMENT_LABELS[value] ?? value,
          }))}
          value={filters.movementType}
          onChange={(movementType) => set({ movementType })}
        />
        <SelectField
          label="Estado"
          items={IOL_ACTIVITY_STATES.map((value) => ({
            value,
            label: STATE_LABELS[value] ?? value,
          }))}
          value={filters.state}
          onChange={(state) => set({ state })}
        />
        <SelectField
          label="Moneda"
          items={IOL_ACTIVITY_CURRENCIES.map((value) => ({
            value,
            label: CURRENCY_LABELS[value] ?? value,
          }))}
          value={filters.currency}
          onChange={(currency) => set({ currency })}
        />
      </div>

      {list.isError && <ErrorNote error={list.error} />}
      {list.isPending && <Loading />}
      {list.data && (
        <>
          <div className="overflow-hidden rounded-lg border border-border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Activo</TableHead>
                  <TableHead>Cantidad</TableHead>
                  <TableHead>Precio</TableHead>
                  <TableHead>Monto neto</TableHead>
                  <TableHead>Cuenta</TableHead>
                  <TableHead>Estado</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {list.data.items.map((item) => (
                  <Row key={item.id} activity={item} />
                ))}
                {list.data.items.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={8}>No hay movimientos en ese rango.</TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
          <p className="text-sm text-muted-foreground">
            {list.data.total} movimiento{list.data.total === 1 ? "" : "s"}.
          </p>
        </>
      )}
    </>
  );
}

function Row({ activity }: { activity: IolActivity }) {
  return (
    <TableRow>
      <TableCell>{formatDateTime(activity.tradeDate)}</TableCell>
      <TableCell>{TYPE_LABELS[activity.type] ?? activity.type}</TableCell>
      <TableCell>
        {activity.symbol ?? "—"}
        {activity.description && (
          <span className="block text-xs text-muted-foreground">{activity.description}</span>
        )}
      </TableCell>
      <TableCell className="fig">{quantity(activity.quantity)}</TableCell>
      <TableCell className="fig">
        {activity.priceCents === 0n
          ? "—"
          : money(activity.priceCents, activity.currency)}
      </TableCell>
      <TableCell
        className={`fig ${activity.netAmountCents < 0n ? "text-destructive" : "font-medium"}`}
      >
        {money(activity.netAmountCents, activity.currency)}
      </TableCell>
      <TableCell>{activity.accountType}</TableCell>
      <TableCell>
        <Badge variant={activity.status === "cancelled" ? "destructive" : "secondary"}>
          {STATUS_LABELS[activity.status] ?? activity.status}
        </Badge>
      </TableCell>
    </TableRow>
  );
}
