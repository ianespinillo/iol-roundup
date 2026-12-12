"use client";

import type { Merchant, TransactionDetail } from "@iol-roundup/shared";
import { Check, Search, ShoppingBag, X } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { Data, ErrorNote, Loading, Page } from "@/components/feedback";
import { TextField } from "@/components/fields";
import { StatusBadge } from "@/components/status-badge";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useMerchants, usePurchase, useTransaction } from "@/lib/api/hooks";
import { DECLINE_REASON_LABELS } from "@/lib/labels";
import { merchantLogo } from "@/lib/merchant-logos";
import { formatCents, parsePesos } from "@/lib/money";
import { cn } from "@/lib/utils";

const QUICK_AMOUNTS = ["1500", "5000", "12000"];

function StoreMark({
  merchant,
  large = false,
  priority = false,
}: {
  merchant: Merchant;
  large?: boolean;
  priority?: boolean;
}) {
  const src = merchantLogo(merchant.name, merchant.logoUrl);
  return (
    <span
      className={cn(
        "flex w-full items-center justify-center rounded-md bg-background/60 px-3",
        large ? "h-12 w-12 px-1.5" : "h-16",
      )}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- local SVG marks, admin URLs unknown
        <img
          src={src}
          alt=""
          className={cn("max-w-full object-contain", large ? "max-h-8" : "max-h-10")}
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : undefined}
        />
      ) : (
        <span
          aria-hidden
          className="font-heading text-xl font-semibold text-muted-foreground"
        >
          {merchant.name[0]}
        </span>
      )}
    </span>
  );
}

export default function PurchasesPage() {
  const merchants = useMerchants();
  const purchase = usePurchase();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [amountText, setAmountText] = useState("");
  const [query, setQuery] = useState("");
  // One key per attempt: retrying after a failure must not pay twice.
  const attempt = useRef<{ signature: string; key: string } | null>(null);

  const items = merchants.data?.items ?? [];
  const selected = items.find((item) => item.id === selectedId) ?? null;
  const visible = items.filter((item) => {
    const text = query.trim().toLowerCase();
    if (!text) return true;
    return (
      item.name.toLowerCase().includes(text) ||
      (item.instrument?.symbol ?? "").toLowerCase().includes(text)
    );
  });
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
        onSuccess: (transaction) => {
          attempt.current = null;
          if (transaction.status === "DECLINED") {
            toast.error(`Compra rechazada en ${selected.name}.`);
          } else {
            toast.success(`Compra realizada en ${selected.name}.`, {
              description: "El redondeo se está invirtiendo en tu cuenta IOL.",
            });
          }
        },
      },
    );
  };

  return (
    <Page
      wide
      title="Hacer compras"
      description="Elegí una tienda y pagá con la tarjeta demo. El redondeo de cada compra se invierte con el dinero de tu cuenta IOL."
    >
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <section className="flex flex-col gap-4">
          <div className="flex flex-col gap-3 border-b border-border pb-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold tracking-[-0.02em]">Tiendas</h2>
              <p className="text-sm text-muted-foreground">
                {items.length} comercios adheridos al redondeo.
              </p>
            </div>
            <label className="relative block w-full sm:w-64">
              <span className="sr-only">Buscar tienda</span>
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden
              />
              <Input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Buscar tienda o ticker"
                className="pl-9"
              />
            </label>
          </div>

          {merchants.isError && <ErrorNote error={merchants.error} />}
          {merchants.isPending && <Loading />}
          {merchants.data && visible.length > 0 && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {visible.map((merchant, index) => {
                const active = selectedId === merchant.id;
                return (
                  <button
                    key={merchant.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setSelectedId(merchant.id);
                      setAmountText("");
                    }}
                    className={cn(
                      "group flex flex-col items-center gap-3 rounded-lg border border-border bg-card p-3 text-center transition-colors hover:border-rule-strong hover:bg-surface",
                      active && "border-ink ring-2 ring-accent/30",
                    )}
                  >
                    <StoreMark merchant={merchant} priority={index === 0} />
                    <span className="flex flex-col gap-0.5">
                      <span className="text-sm font-medium leading-tight text-ink">
                        {merchant.name}
                      </span>
                      <span className="fig text-xs text-muted-foreground">
                        {merchant.instrument?.symbol ?? "sin cotización"}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          )}
          {merchants.data && visible.length === 0 && (
            <p className="rounded-lg border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
              No encontramos una tienda con “{query}”.
            </p>
          )}
        </section>

        <aside className="lg:sticky lg:top-6 lg:h-fit">
          {selected ? (
            <PaymentPanel
              merchant={selected}
              amountText={amountText}
              setAmountText={setAmountText}
              valid={valid}
              pending={purchase.isPending}
              onPay={pay}
            />
          ) : (
            <EmptyPanel />
          )}
          {purchase.isError && (
            <div className="mt-4">
              <ErrorNote error={purchase.error} />
            </div>
          )}
        </aside>
      </div>

      {purchase.data && <Receipt purchase={purchase.data} />}
    </Page>
  );
}

function PaymentPanel({
  merchant,
  amountText,
  setAmountText,
  valid,
  pending,
  onPay,
}: {
  merchant: Merchant;
  amountText: string;
  setAmountText: (value: string) => void;
  valid: boolean;
  pending: boolean;
  onPay: () => void;
}) {
  return (
    <div className="overflow-hidden rounded-lg border border-border bg-card">
      <div className="flex items-center gap-3 border-b border-dashed border-border p-5">
        <StoreMark merchant={merchant} large />
        <div className="min-w-0">
          <h2 className="truncate text-lg font-semibold leading-tight tracking-[-0.02em]">
            {merchant.name}
          </h2>
          <p className="text-xs text-muted-foreground">Pagás con la tarjeta demo</p>
        </div>
      </div>
      <div className="flex flex-col gap-4 p-5">
        <TextField
          label="Monto de la compra ($)"
          inputMode="decimal"
          placeholder="1.350,40"
          value={amountText}
          onChange={(event) => setAmountText(event.target.value)}
          error={amountText && !valid ? "Ingresá un monto válido." : undefined}
        />
        <div className="flex flex-wrap gap-2">
          {QUICK_AMOUNTS.map((quick) => (
            <button
              key={quick}
              type="button"
              onClick={() => setAmountText(quick)}
              className="rounded-full border border-rule-strong px-3 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-ink hover:text-ink"
            >
              {formatCents(BigInt(quick) * 100n)}
            </button>
          ))}
        </div>
        <div className="rounded-md bg-muted/50 px-3 py-2 text-sm leading-relaxed text-muted-foreground">
          El redondeo se calcula con tu estrategia al confirmar el pago.
        </div>
        <Button type="button" size="lg" disabled={!valid || pending} onClick={onPay}>
          {pending ? "Procesando…" : `Pagar en ${merchant.name}`}
        </Button>
        <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
          <ShoppingBag className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          La tarjeta no muestra saldo: en la demo tiene siempre lo necesario. El redondeo se
          invierte con el dinero de tu cuenta IOL.
        </p>
      </div>
    </div>
  );
}

function EmptyPanel() {
  return (
    <div className="rounded-lg border border-border bg-card p-6">
      <h2 className="text-xl font-semibold tracking-[-0.02em]">
        Una compra, tres pasos.
      </h2>
      <ol className="mt-5 flex flex-col gap-4">
        {[
          "Elegí una tienda de la izquierda.",
          "Ingresá el monto y pagá con la tarjeta demo.",
          "El redondeo se suma y se invierte en tu cuenta IOL.",
        ].map((text, index) => (
          <li key={text} className="flex gap-3 text-sm">
            <span className="fig grid size-6 shrink-0 place-items-center rounded-full bg-muted text-xs text-ink">
              {index + 1}
            </span>
            <span className="leading-relaxed text-muted-foreground">{text}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

function Receipt({ purchase }: { purchase: TransactionDetail }) {
  // Polls while the investment is still in progress.
  const { data: transaction = purchase } = useTransaction(purchase.id);
  const declined = transaction.status === "DECLINED";
  const funding = transaction.fundingBreakdown;
  const iol = funding?.iolCents ?? 0n;

  return (
    <div className="mt-8 overflow-hidden rounded-lg border border-ink/15 bg-card" role="status">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-dashed border-border p-5">
        <div className="flex items-center gap-3">
          <span
            className={`grid size-10 place-items-center rounded-full text-primary-foreground ${
              declined ? "bg-destructive" : "bg-primary"
            }`}
          >
            {declined ? (
              <X className="size-5" aria-hidden />
            ) : (
              <Check className="size-5" aria-hidden />
            )}
          </span>
          <div>
            <h2 className="text-lg font-semibold tracking-[-0.02em]">
              {declined ? "Compra rechazada" : "Pago aprobado"} en{" "}
              {transaction.merchant.name}
            </h2>
            <p className="text-xs text-muted-foreground">Comprobante de la compra demo</p>
          </div>
        </div>
        <StatusBadge status={transaction.status} />
      </div>
      <div className="flex flex-col gap-4 p-5">
        {transaction.declineReason && (
          <p className="text-sm text-destructive">
            {DECLINE_REASON_LABELS[transaction.declineReason]}
          </p>
        )}
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <Data label="Compra">{formatCents(transaction.amountCents)}</Data>
          <Data label="Redondeo">{formatCents(transaction.roundupCents)}</Data>
          <Data label="Monto fijo">{formatCents(transaction.fixedCents)}</Data>
          <Data label="A invertir">{formatCents(transaction.investableCents)}</Data>
          {iol > 0n && <Data label="Redondeo desde IOL">{formatCents(iol)}</Data>}
          <Data label="Destino">
            {transaction.intents.map((intent) => intent.symbol).join(", ") || "Sin inversión"}
          </Data>
        </dl>
        {transaction.shortfallCents > 0n && (
          <p className="text-sm text-destructive">
            Inversión cancelada: faltaron {formatCents(transaction.shortfallCents)}.
          </p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <Badge variant="outline">Demo</Badge>
          <Link
            href={`/movimientos/${transaction.id}`}
            className="text-sm font-medium text-clay-deep underline underline-offset-4 hover:text-ink"
          >
            Ver la traza
          </Link>
        </div>
      </div>
    </div>
  );
}
