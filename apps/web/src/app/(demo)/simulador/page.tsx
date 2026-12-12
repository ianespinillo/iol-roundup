"use client";

import { MAX_OPERATION_CENTS, type Merchant, type Transaction } from "@iol-roundup/shared";
import Link from "next/link";
import { useRef, useState } from "react";
import { ErrorNote, Data, Page } from "@/components/feedback";
import { TextField } from "@/components/fields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { useBalances, useMerchants, usePurchase, useTransaction } from "@/lib/api/hooks";
import { DECLINE_REASON_LABELS, TRANSACTION_STATUS_LABELS } from "@/lib/labels";
import { centsToInput, formatCents, parsePesos } from "@/lib/money";

function Logo({ merchant }: { merchant: Merchant }) {
  return merchant.logoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element -- remote hosts are unknown
    <img src={merchant.logoUrl} alt="" className="size-6 rounded" />
  ) : (
    <span aria-hidden className="flex size-6 items-center justify-center rounded bg-muted text-xs">
      {merchant.name[0]}
    </span>
  );
}

export default function SimulatorPage() {
  const merchants = useMerchants();
  const balances = useBalances();
  const purchase = usePurchase();
  const [merchantId, setMerchantId] = useState<string | null>(null);
  const [amountText, setAmountText] = useState("");
  // One key per attempt: retrying after a failure must not buy twice.
  const attempt = useRef<{ signature: string; key: string } | null>(null);

  const items = merchants.data?.items ?? [];
  const selected = items.find((item) => item.id === merchantId);
  const amount = parsePesos(amountText);
  const valid = amount !== null && amount > 0n && amount <= MAX_OPERATION_CENTS;

  const swipe = (merchant: string, cents: bigint) => {
    setMerchantId(merchant);
    setAmountText(centsToInput(cents));
    const signature = `${merchant}:${cents}`;
    if (attempt.current?.signature !== signature) {
      attempt.current = { signature, key: crypto.randomUUID() };
    }
    purchase.mutate(
      { merchantId: merchant, amountCents: cents, key: attempt.current.key },
      {
        onSuccess: () => {
          attempt.current = null;
        },
      },
    );
  };

  const mcdonalds = items.find((item) => item.name.startsWith("McDonald"));
  const kiosk = items.find((item) => item.name.startsWith("Kiosco"));
  const spendable = balances.data?.spendableCents ?? 0n;
  const scenarios = [
    { label: "Compra en McDonald's $1.350,40", merchant: mcdonalds, amount: 135_040n },
    { label: "Compra en kiosco (sin cotización)", merchant: kiosk, amount: 135_040n },
    { label: "Compra fuera de horario", merchant: mcdonalds, amount: 250_000n },
    {
      label: "Compra con saldo justo (inversión cancelada)",
      merchant: selected ?? kiosk,
      amount: spendable,
    },
  ];

  return (
    <Page title="Simulador de compras">
      {merchants.isError && <ErrorNote error={merchants.error} />}
      <div className="grid gap-4 md:grid-cols-2">
        <Command className="border">
          <CommandInput placeholder="Buscar comercio" />
          <CommandList>
            <CommandEmpty>{merchants.isPending ? "Cargando…" : "Sin comercios."}</CommandEmpty>
            <CommandGroup>
              {items.map((merchant) => (
                <CommandItem
                  key={merchant.id}
                  value={merchant.name}
                  data-checked={merchant.id === merchantId}
                  onSelect={() => setMerchantId(merchant.id)}
                >
                  <Logo merchant={merchant} />
                  <span>{merchant.name}</span>
                  <span className="text-muted-foreground">
                    {merchant.instrument?.symbol ?? "sin cotización"}
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>

        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (merchantId && valid) swipe(merchantId, amount);
          }}
        >
          <p>Comercio: {selected?.name ?? "elegí uno de la lista"}</p>
          {balances.data && <p>Saldo disponible: {formatCents(spendable)}</p>}
          <TextField
            label="Monto ($)"
            inputMode="decimal"
            placeholder="1.350,40"
            value={amountText}
            onChange={(event) => setAmountText(event.target.value)}
            error={amountText && !valid ? "Ingresá un monto válido." : undefined}
          />
          <Button type="submit" disabled={!merchantId || !valid || purchase.isPending}>
            {purchase.isPending ? "Procesando…" : "Pasar tarjeta"}
          </Button>
          <div className="flex flex-col gap-2 border-t pt-3">
            <span className="text-sm font-medium">Escenarios</span>
            {scenarios.map((scenario) => (
              <Button
                key={scenario.label}
                type="button"
                variant="outline"
                className="h-auto py-1 whitespace-normal"
                disabled={!scenario.merchant || scenario.amount <= 0n || purchase.isPending}
                onClick={() => swipe(scenario.merchant!.id, scenario.amount)}
              >
                {scenario.label}
              </Button>
            ))}
            <p className="text-xs text-muted-foreground">
              La orden queda en cola fuera de horario solo si el servidor usa el horario de
              mercado. La inversión con saldo justo se cancela si no hay saldo para la próxima
              compra ni para invertir.
            </p>
          </div>
        </form>
      </div>
      {purchase.data && <Result key={purchase.data.id} purchase={purchase.data} />}
    </Page>
  );
}

function Result({ purchase }: { purchase: Transaction }) {
  // Polls while the investment is still in progress.
  const { data: transaction = purchase } = useTransaction(purchase.id);
  const declined = transaction.status === "DECLINED";
  return (
    <Card role="status">
      <CardHeader>
        <CardTitle>
          {declined ? "Compra rechazada" : "Compra aprobada"} en {transaction.merchant.name}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Badge variant={declined ? "destructive" : "secondary"}>
          {TRANSACTION_STATUS_LABELS[transaction.status]}
        </Badge>
        {transaction.declineReason && <p>{DECLINE_REASON_LABELS[transaction.declineReason]}</p>}
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Data label="Gasto">{formatCents(transaction.amountCents)}</Data>
          <Data label="Redondeo">{formatCents(transaction.roundupCents)}</Data>
          <Data label="A invertir">{formatCents(transaction.investableCents)}</Data>
          <Data label="Destino">
            {transaction.intents.map((intent) => intent.symbol).join(", ") || "Sin inversión"}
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
