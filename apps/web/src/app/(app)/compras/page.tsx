"use client";

import type { Merchant, TransactionDetail } from "@iol-roundup/shared";
import Link from "next/link";
import { useRef, useState } from "react";
import { CardBalance } from "@/components/card-balance";
import { Data, ErrorNote, Loading, Page } from "@/components/feedback";
import { TextField } from "@/components/fields";
import { IolAccountBalances } from "@/components/iol-account";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useMerchants, usePurchase, useTransaction } from "@/lib/api/hooks";
import { DECLINE_REASON_LABELS } from "@/lib/labels";
import { formatCents, parsePesos } from "@/lib/money";
import { cn } from "@/lib/utils";

function Logo({ merchant, size = "size-12" }: { merchant: Merchant; size?: string }) {
  return merchant.logoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element -- remote hosts are unknown
    <img src={merchant.logoUrl} alt="" className={cn(size, "rounded")} />
  ) : (
    <span
      aria-hidden
      className={cn(
        size,
        "flex items-center justify-center rounded bg-muted text-lg font-semibold",
      )}
    >
      {merchant.name[0]}
    </span>
  );
}

export default function PurchasesPage() {
  const merchants = useMerchants();
  const purchase = usePurchase();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [amountText, setAmountText] = useState("");
  // One key per attempt: retrying after a failure must not pay twice.
  const attempt = useRef<{ signature: string; key: string } | null>(null);

  const items = merchants.data?.items ?? [];
  const selected = items.find((item) => item.id === selectedId) ?? null;
  const amount = parsePesos(amountText);
  const valid = amount !== null && amount > 0n;

  const pay = () => {
    if (!selected || amount === null || amount <= 0n) return;
    const signature = `${selected.id}:${amount.toString()}`;
    if (attempt.current?.signature !== signature) {
      attempt.current = { signature, key: crypto.randomUUID() };
    }
    purchase.mutate(
      {
        merchantId: selected.id,
        amountCents: amount,
        key: attempt.current.key,
      },
      {
        onSuccess: () => {
          attempt.current = null;
        },
      },
    );
  };

  return (
    <Page title="Hacer compras">
      <p className="text-sm text-muted-foreground">
        Elegí una tienda y pagá con la tarjeta. El redondeo de cada compra se invierte
        con el dinero de tu cuenta IOL.
      </p>

      <div className="grid gap-3 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Saldo de la tarjeta</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            <CardBalance />
            <p className="text-sm text-muted-foreground">
              Dinero de demo para las compras. La tarjeta tiene siempre lo necesario.
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>Cuenta IOL</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            <IolAccountBalances />
            <p className="text-sm text-muted-foreground">
              El redondeo se invierte desde esta cuenta.
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>Tiendas</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {merchants.isError && <ErrorNote error={merchants.error} />}
            {merchants.isPending && <Loading />}
            {merchants.data && (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                {items.map((merchant) => (
                  <button
                    key={merchant.id}
                    type="button"
                    onClick={() => {
                      setSelectedId(merchant.id);
                      setAmountText("");
                    }}
                    className={cn(
                      "flex aspect-square flex-col items-center justify-center gap-2 rounded-xl border p-3 text-center transition hover:border-primary hover:shadow-sm",
                      selectedId === merchant.id &&
                        "border-primary ring-2 ring-primary/30",
                    )}
                  >
                    <Logo merchant={merchant} />
                    <span className="text-sm font-semibold leading-tight">
                      {merchant.name}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {merchant.instrument?.symbol ?? "sin cotización"}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        <div>
          {selected ? (
            <Card>
              <CardHeader className="flex flex-row items-center gap-3">
                <Logo merchant={selected} size="size-10" />
                <div>
                  <CardTitle>Pagar en {selected.name}</CardTitle>
                  <p className="text-sm text-muted-foreground">
                    Compra simulada con la tarjeta, en pesos.
                  </p>
                </div>
              </CardHeader>
              <CardContent className="flex flex-col gap-3">
                <CardBalance />
                <TextField
                  label="Monto de la compra ($)"
                  inputMode="decimal"
                  placeholder="1.350,40"
                  value={amountText}
                  onChange={(event) => setAmountText(event.target.value)}
                  error={
                    amountText && !valid ? "Ingresá un monto válido." : undefined
                  }
                />
                <Button
                  type="button"
                  disabled={!valid || purchase.isPending}
                  onClick={pay}
                >
                  {purchase.isPending
                    ? "Procesando…"
                    : `Pagar en ${selected.name}`}
                </Button>
                <p className="text-xs text-muted-foreground">
                  El redondeo de esta compra se invierte con el dinero de tu cuenta
                  IOL.
                </p>
                {purchase.isError && <ErrorNote error={purchase.error} />}
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="p-4 text-sm text-muted-foreground">
                Elegí una tienda de la izquierda para pagar.
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      {purchase.data && <Receipt purchase={purchase.data} />}
    </Page>
  );
}

function Receipt({ purchase }: { purchase: TransactionDetail }) {
  // Polls while the investment is still in progress.
  const { data: transaction = purchase } = useTransaction(purchase.id);
  const declined = transaction.status === "DECLINED";
  const funding = transaction.fundingBreakdown;
  const iol = funding?.iolCents ?? 0n;

  return (
    <Card role="status">
      <CardHeader>
        <CardTitle>
          {declined ? "Compra rechazada" : "Pago aprobado"} en{" "}
          {transaction.merchant.name}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <StatusBadge status={transaction.status} />
        {transaction.declineReason && (
          <p>{DECLINE_REASON_LABELS[transaction.declineReason]}</p>
        )}
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Data label="Compra">{formatCents(transaction.amountCents)}</Data>
          <Data label="Redondeo">{formatCents(transaction.roundupCents)}</Data>
          <Data label="Monto fijo">{formatCents(transaction.fixedCents)}</Data>
          <Data label="A invertir">{formatCents(transaction.investableCents)}</Data>
          {iol > 0n && (
            <Data label="Redondeo desde IOL">{formatCents(iol)}</Data>
          )}
          <Data label="Destino">
            {transaction.intents.map((intent) => intent.symbol).join(", ") ||
              "Sin inversión"}
          </Data>
        </dl>
        {transaction.shortfallCents > 0n && (
          <p>Inversión cancelada: faltaron {formatCents(transaction.shortfallCents)}.</p>
        )}
        <Link href={`/movimientos/${transaction.id}`} className="underline">
          Ver la traza
        </Link>
      </CardContent>
    </Card>
  );
}
