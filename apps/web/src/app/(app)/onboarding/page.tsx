"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { ErrorNote, Loading, Page } from "@/components/feedback";
import { StrategyForm } from "@/components/strategy-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useCard, useIssueCard } from "@/lib/api/hooks";

const STEPS = ["1. Tarjeta", "2. Estrategia"];

export default function OnboardingPage() {
  const router = useRouter();
  const [step, setStep] = useState(0);

  return (
    <Page
      title="Configurá tu cuenta"
      description="Dos pasos para empezar a redondear: emití la tarjeta demo y elegí tu estrategia."
    >
      <Tabs value={step} className="gap-6">
        <TabsList>
          {STEPS.map((label, index) => (
            // Later steps are reached by finishing the previous one.
            <TabsTrigger key={label} value={index} disabled={index > step} onClick={() => setStep(index)}>
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value={0}>
          <CardStep onDone={() => setStep(1)} />
        </TabsContent>
        <TabsContent value={1}>
          <StrategyForm onSaved={() => router.push("/dashboard")} />
        </TabsContent>
      </Tabs>
    </Page>
  );
}

function CardStep({ onDone }: { onDone: () => void }) {
  const card = useCard();
  const issue = useIssueCard();

  if (card.isError) return <ErrorNote error={card.error} />;
  if (card.data === undefined) return <Loading />;

  return (
    <Card className="max-w-xl">
      <CardHeader>
        <CardTitle>Tu tarjeta simulada</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {issue.data ? (
          // The only time the PAN and CVV are ever shown.
          <>
            <div className="rounded-lg bg-primary p-5 text-primary-foreground">
              <p className="text-xs text-primary-foreground/60">Número</p>
              <p className="fig mt-2 text-lg tracking-[0.1em]">
                {issue.data.pan.replace(/(.{4})(?=.)/g, "$1 ")}
              </p>
              <div className="mt-5 flex gap-8 text-xs">
                <span>
                  <span className="block text-primary-foreground/60">CVV</span>
                  <span className="fig mt-1 block text-sm">{issue.data.cvv}</span>
                </span>
                <span>
                  <span className="block text-primary-foreground/60">Vence</span>
                  <span className="fig mt-1 block text-sm">
                    {String(issue.data.card.expiryMonth).padStart(2, "0")}/
                    {issue.data.card.expiryYear}
                  </span>
                </span>
              </div>
            </div>
            <p className="text-sm text-muted-foreground">
              Guardalos ahora: no vamos a mostrarlos otra vez.
            </p>
            <Button
              className="self-start"
              onClick={() => {
                issue.reset();
                onDone();
              }}
            >
              Ya lo guardé
            </Button>
          </>
        ) : card.data ? (
          <>
            <p className="text-sm text-muted-foreground">
              Ya tenés una tarjeta terminada en{" "}
              <span className="fig font-medium text-ink">{card.data.last4}</span>.
            </p>
            <Button className="self-start" onClick={onDone}>
              Continuar
            </Button>
          </>
        ) : (
          <>
            <p className="text-sm leading-relaxed text-muted-foreground">
              La tarjeta demo paga tus compras y genera el redondeo. No muestra saldo.
            </p>
            <Button className="self-start" disabled={issue.isPending} onClick={() => issue.mutate()}>
              {issue.isPending ? "Emitiendo…" : "Emitir tarjeta"}
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
