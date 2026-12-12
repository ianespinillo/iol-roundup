"use client";

import {
  IOL_ACTIVITY_CURRENCIES,
  IOL_ACTIVITY_MOVEMENT_TYPES,
  IOL_ACTIVITY_STATES,
  type IolActivity,
} from "@iol-roundup/shared";
import { useState } from "react";
import { ErrorNote, Loading, Page } from "@/components/feedback";
import { SelectField, TextField } from "@/components/fields";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useIolActivities } from "@/lib/api/hooks";
import { formatDateTime } from "@/lib/labels";
import { formatCents, formatUsdCents } from "@/lib/money";

const ALL = "all";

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
    <Page title="Movimientos">
      <p className="text-sm text-muted-foreground">
        Movimientos reales de tu cuenta IOL (por defecto, últimos 30 días).
      </p>
      <div className="flex flex-wrap items-end gap-3">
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
          <p className="text-sm text-muted-foreground">
            {list.data.total} movimiento{list.data.total === 1 ? "" : "s"}.
          </p>
        </>
      )}
    </Page>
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
      <TableCell>{quantity(activity.quantity)}</TableCell>
      <TableCell>
        {activity.priceCents === 0n
          ? "—"
          : money(activity.priceCents, activity.currency)}
      </TableCell>
      <TableCell
        className={activity.netAmountCents < 0n ? "text-destructive" : undefined}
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
