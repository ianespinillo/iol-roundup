"use client";

import Link from "next/link";
import { Balances } from "@/components/balances";
import { ErrorNote, Loading, Page } from "@/components/feedback";
import { IolAccountBalances } from "@/components/iol-account";
import { TopUpForm } from "@/components/top-up-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useCard, useSetCardStatus } from "@/lib/api/hooks";
import { formatCents } from "@/lib/money";

const STATUS = { ACTIVE: "Activa", FROZEN: "Congelada", CANCELLED: "Dada de baja" } as const;

export default function CardPage() {
  const card = useCard();
  const setStatus = useSetCardStatus();

  return (
    <Page title="Tarjeta">
      {card.isError && <ErrorNote error={card.error} />}
      {card.isPending && <Loading />}
      {card.data === null && (
        <p>
          Todavía no tenés tarjeta.{" "}
          <Link href="/onboarding" className="underline">
            Emitila acá
          </Link>
          .
        </p>
      )}
      {card.data && (
        <Card>
          <CardHeader>
            <CardTitle className="font-mono">{card.data.maskedPan}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-2">
            <p>
              Terminada en {card.data.last4} · Vence{" "}
              {String(card.data.expiryMonth).padStart(2, "0")}/{card.data.expiryYear}
            </p>
            <p>Límite diario: {formatCents(card.data.dailyLimitCents)}</p>
            <Badge variant={card.data.status === "ACTIVE" ? "default" : "destructive"}>
              {STATUS[card.data.status]}
            </Badge>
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
                {card.data.status === "ACTIVE" ? "Congelar" : "Reactivar"}
              </Button>
            )}
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader>
          <CardTitle>Cuenta IOL</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">
            Saldo y tenencias reales de tu cuenta IOL.
          </p>
          <IolAccountBalances />
          <div className="flex gap-3 text-sm">
            <Link href="/portafolio" className="underline">
              Ver posiciones
            </Link>
            <Link href="/movimientos" className="underline">
              Ver movimientos
            </Link>
          </div>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>Saldo de demo para compras</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <p className="text-sm text-muted-foreground">
            Dinero ficticio para probar el redondeo con la tarjeta. No es tu cuenta IOL.
          </p>
          <Balances />
          <TopUpForm />
        </CardContent>
      </Card>
    </Page>
  );
}
