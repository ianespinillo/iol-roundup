"use client";

import { TRANSACTION_STATUSES, type TransactionStatus } from "@iol-roundup/shared";
import Link from "next/link";
import { useState } from "react";
import { ErrorNote, Loading, Page } from "@/components/feedback";
import { SelectField, TextField } from "@/components/fields";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useMerchants, useTransactions } from "@/lib/api/hooks";
import { formatDateTime, TRANSACTION_STATUS_LABELS } from "@/lib/labels";
import { formatCents } from "@/lib/money";

const PAGE_SIZE = 20;
const ALL = "all";

/** A local calendar day as the instant it starts or ends. */
const dayBound = (day: string, time: string) =>
  day ? new Date(`${day}T${time}`).toISOString() : undefined;

export default function TransactionsPage() {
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
    <Page title="Movimientos">
      <div className="flex flex-wrap items-end gap-3">
        <TextField label="Desde" type="date" value={filters.from} onChange={(e) => set({ from: e.target.value })} />
        <TextField label="Hasta" type="date" value={filters.to} onChange={(e) => set({ to: e.target.value })} />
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
            ...(merchants.data?.items ?? []).map((m) => ({ value: m.id, label: m.name })),
          ]}
          value={filters.merchantId}
          onChange={(merchantId) => set({ merchantId })}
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
                <TableHead>Comercio</TableHead>
                <TableHead>Gasto</TableHead>
                <TableHead>Redondeo</TableHead>
                <TableHead>Monto fijo</TableHead>
                <TableHead>Destino</TableHead>
                <TableHead>Estado</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.data.items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell>
                    <Link href={`/movimientos/${item.id}`} className="underline">
                      {formatDateTime(item.createdAt)}
                    </Link>
                  </TableCell>
                  <TableCell>{item.merchant.name}</TableCell>
                  <TableCell>{formatCents(item.amountCents)}</TableCell>
                  <TableCell>{formatCents(item.roundupCents)}</TableCell>
                  <TableCell>{formatCents(item.fixedCents)}</TableCell>
                  <TableCell>{item.intents.map((i) => i.symbol).join(", ") || "—"}</TableCell>
                  <TableCell>
                    <StatusBadge status={item.status} />
                  </TableCell>
                </TableRow>
              ))}
              {list.data.items.length === 0 && (
                <TableRow>
                  <TableCell colSpan={7}>No hay movimientos.</TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
          <div className="flex items-center gap-2 text-sm">
            <Button
              size="sm"
              variant="outline"
              disabled={filters.page <= 1}
              onClick={() => set({ page: filters.page - 1 })}
            >
              Anterior
            </Button>
            Página {filters.page} de {pages}
            <Button
              size="sm"
              variant="outline"
              disabled={filters.page >= pages}
              onClick={() => set({ page: filters.page + 1 })}
            >
              Siguiente
            </Button>
          </div>
        </>
      )}
    </Page>
  );
}
