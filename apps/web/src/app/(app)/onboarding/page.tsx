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
    <Page title="Configurá tu cuenta">
      <Tabs value={step}>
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
    <Card>
      <CardHeader>
        <CardTitle>Tu tarjeta simulada</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {issue.data ? (
          // The only time the PAN and CVV are ever shown.
          <>
            <p className="font-mono text-xl">{issue.data.pan.replace(/(.{4})(?=.)/g, "$1 ")}</p>
            <p>
              CVV <span className="font-mono">{issue.data.cvv}</span> · Vence{" "}
              {String(issue.data.card.expiryMonth).padStart(2, "0")}/{issue.data.card.expiryYear}
            </p>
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
            <p>Ya tenés una tarjeta terminada en {card.data.last4}.</p>
            <Button className="self-start" onClick={onDone}>
              Continuar
            </Button>
          </>
        ) : (
          <Button className="self-start" disabled={issue.isPending} onClick={() => issue.mutate()}>
            {issue.isPending ? "Emitiendo…" : "Emitir tarjeta"}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
