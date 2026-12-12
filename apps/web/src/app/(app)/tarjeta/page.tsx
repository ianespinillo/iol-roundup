"use client";

import { CreditCard, Snowflake } from "lucide-react";
import Link from "next/link";
import { ErrorNote, Loading, Page } from "@/components/feedback";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useCard, useSetCardStatus } from "@/lib/api/hooks";

const STATUS = { ACTIVE: "Activa", FROZEN: "Congelada", CANCELLED: "Dada de baja" } as const;

export default function CardPage() {
  const card = useCard();
  const setStatus = useSetCardStatus();

  return (
    <Page
      title="Tarjeta"
      description="La tarjeta demo que paga tus compras y genera el redondeo para invertir."
    >
      {card.isError && <ErrorNote error={card.error} />}
      {card.isPending && <Loading />}
      {card.data === null && (
        <Card>
          <CardContent className="flex flex-col items-start gap-3 p-6">
            <span className="grid size-12 place-items-center rounded-full bg-muted text-muted-foreground">
              <CreditCard className="size-6" aria-hidden />
            </span>
            <div>
              <p className="font-medium text-ink">Todavía no tenés tarjeta.</p>
              <p className="text-sm text-muted-foreground">
                Emitila en un minuto y empezá a redondear tus compras.
              </p>
            </div>
            <Button nativeButton={false} render={<Link href="/onboarding" />}>
              Emitir mi tarjeta
            </Button>
          </CardContent>
        </Card>
      )}
      {card.data && (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div className="relative overflow-hidden rounded-xl bg-primary p-6 text-primary-foreground shadow-[var(--shadow-lift)]">
            <div className="flex items-start justify-between">
              <span className="font-heading text-lg font-semibold tracking-[-0.02em]">
                Redondeo
              </span>
              <span className="rounded-full border border-primary-foreground/25 px-2 py-0.5 text-[10px] font-medium">
                IOL
              </span>
            </div>
            <p className="fig mt-12 text-xl tracking-[0.12em] text-primary-foreground/95">
              {card.data.maskedPan}
            </p>
            <div className="mt-8 flex items-end justify-between gap-4">
              <div>
                <p className="text-[10px] text-primary-foreground/60">Vence</p>
                <p className="fig mt-1 text-sm">
                  {String(card.data.expiryMonth).padStart(2, "0")}/{card.data.expiryYear}
                </p>
              </div>
              <span className="rounded-full bg-primary-foreground/15 px-2.5 py-1 text-xs font-medium text-primary-foreground">
                {STATUS[card.data.status]}
              </span>
            </div>
          </div>

          <Card>
            <CardHeader>
              <CardTitle>Estado de la tarjeta</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <p className="text-sm leading-relaxed text-muted-foreground">
                Terminada en {card.data.last4}. La tarjeta no muestra saldo: en la demo tiene
                siempre lo necesario.
              </p>
              {card.data.status !== "CANCELLED" && (
                <Button
                  variant="outline"
                  className="self-start"
                  disabled={setStatus.isPending}
                  onClick={() =>
                    setStatus.mutate({
                      id: card.data!.id,
                      status: card.data!.status === "ACTIVE" ? "FROZEN" : "ACTIVE",
                    })
                  }
                >
                  <Snowflake className="size-4" aria-hidden />
                  {card.data.status === "ACTIVE" ? "Congelar" : "Reactivar"}
                </Button>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      <Card className="border-clay/30 bg-clay/5">
        <CardHeader>
          <CardTitle>Compras con la tarjeta</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col items-start gap-3">
          <p className="text-sm leading-relaxed text-muted-foreground">
            El redondeo de cada compra se invierte con el dinero de tu cuenta IOL. La tarjeta
            es simulada; la cuenta es real.
          </p>
          <Button nativeButton={false} render={<Link href="/compras" />}>
            Hacer compras
          </Button>
        </CardContent>
      </Card>
    </Page>
  );
}
