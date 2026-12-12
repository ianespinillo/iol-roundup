"use client";

import Link from "next/link";
import { ErrorNote, Loading, Page } from "@/components/feedback";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useCard, useSetCardStatus } from "@/lib/api/hooks";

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
          <CardTitle>Compras con la tarjeta</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">
            La tarjeta no muestra saldo: en la demo tiene siempre lo necesario. El
            redondeo de cada compra se invierte con el dinero de la cuenta IOL.
          </p>
          <Link href="/compras" className="self-start text-sm underline">
            Hacer compras
          </Link>
        </CardContent>
      </Card>

    </Page>
  );
}
