"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import {
  computeRounding,
  DESTINATION_MODES,
  ROUNDING_LEVELS,
  type Strategy,
  strategyUpdateSchema,
  type StrategyUpdate,
} from "@iol-roundup/shared";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Slider } from "@/components/ui/slider";
import {
  useActivateRoute,
  useMerchants,
  useRoutes,
  useSaveStrategy,
  useStrategy,
} from "@/lib/api/hooks";
import { previewQuery } from "@/lib/api/queries";
import {
  DESTINATION_MODE_LABELS,
  INTENT_REASON_LABELS,
  ROUNDING_LEVEL_LABELS,
} from "@/lib/labels";
import { centsToInput, formatCents, parsePesos } from "@/lib/money";
import { Data, ErrorNote, Loading } from "./feedback";
import { SelectField, TextField } from "./fields";
import { ResidualEditor } from "./residual-editor";
import { SymbolPicker } from "./symbol-picker";

export function StrategyForm({ onSaved }: { onSaved?: () => void }) {
  const strategy = useStrategy();
  if (strategy.isError) return <ErrorNote error={strategy.error} />;
  if (!strategy.data) return <Loading />;
  return <Form initial={strategy.data} onSaved={onSaved} />;
}

function Form({ initial, onSaved }: { initial: Strategy; onSaved?: () => void }) {
  const save = useSaveStrategy();
  const routes = useRoutes();
  const activate = useActivateRoute();
  const [draft, setDraft] = useState<StrategyUpdate>(initial);
  const [fixedText, setFixedText] = useState(centsToInput(initial.fixedAmountCents));
  const [exampleText, setExampleText] = useState("1350,40");
  const set = (patch: Partial<StrategyUpdate>) => setDraft((current) => ({ ...current, ...patch }));

  const fixed = parsePesos(fixedText || "0");
  const example = parsePesos(exampleText);
  const preview =
    fixed !== null && example !== null
      ? computeRounding(example, draft.roundingLevel, fixed)
      : null;
  const needsRoute =
    draft.destinationMode === "MERCHANT_PERCENT" ||
    draft.destinationMode === "ROUTE_ONLY";
  const activeRouteId =
    routes.data?.items.find((route) => route.isActive)?.id ?? initial.activeRouteId;

  return (
    <form
      className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]"
      onSubmit={(event) => {
        event.preventDefault();
        if (fixed === null) return;
        // Encoding drops the read-only `activeRouteId` that came with the strategy.
        save.mutate({ ...draft, fixedAmountCents: fixed }, { onSuccess: () => onSaved?.() });
      }}
    >
      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader>
            <CardTitle>Redondeo</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-5">
            <div className="flex flex-col gap-2.5">
              <span className="text-sm font-medium text-ink">Nivel de redondeo</span>
              <RadioGroup
                className="gap-2.5"
                value={draft.roundingLevel}
                onValueChange={(level) =>
                  set({ roundingLevel: strategyUpdateSchema.shape.roundingLevel.parse(level) })
                }
              >
                {ROUNDING_LEVELS.map((level) => (
                  <Label
                    key={level}
                    className="flex cursor-pointer items-center gap-3 rounded-md border border-border bg-background/40 px-3 py-2.5 font-normal transition-colors hover:bg-muted/50"
                  >
                    <RadioGroupItem value={level} />
                    {ROUNDING_LEVEL_LABELS[level]}
                  </Label>
                ))}
              </RadioGroup>
            </div>

            <TextField
              label="Monto fijo por compra ($)"
              inputMode="decimal"
              value={fixedText}
              onChange={(event) => setFixedText(event.target.value)}
              error={fixed === null ? "Ingresá un monto válido." : undefined}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Destino de la inversión</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-5">
            <SelectField
              label="Modo"
              items={DESTINATION_MODES.map((mode) => ({ value: mode, label: DESTINATION_MODE_LABELS[mode] }))}
              value={draft.destinationMode}
              onChange={(destinationMode) => set({ destinationMode })}
            />

            {draft.destinationMode === "MERCHANT_PERCENT" && (
              <div className="flex flex-col gap-2">
                <span className="text-sm font-medium text-ink">
                  Porcentaje al comercio: {draft.merchantPercent} %
                </span>
                <Slider
                  aria-label="Porcentaje al comercio"
                  value={[draft.merchantPercent]}
                  onValueChange={(value) =>
                    set({ merchantPercent: Array.isArray(value) ? value[0]! : (value as number) })
                  }
                />
              </div>
            )}

            {needsRoute && (
              <div className="flex flex-col gap-2">
                <SelectField
                  label="Ruta activa"
                  placeholder={
                    routes.data?.items.length ? "Elegí una ruta" : "No tenés rutas guardadas"
                  }
                  items={(routes.data?.items ?? []).map((route) => ({
                    value: route.id,
                    label: `${route.name}${route.isActive ? " (activa)" : ""}`,
                  }))}
                  value={activeRouteId}
                  onChange={(id) => activate.mutate(id)}
                />
                {!activeRouteId && (
                  <p className="text-sm text-destructive">
                    Elegí una ruta para este modo. Podés crearla en{" "}
                    <Link href="/rutas" className="underline">
                      Rutas
                    </Link>
                    .
                  </p>
                )}
                {routes.isError && <ErrorNote error={routes.error} />}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-medium text-ink">ETF por defecto</span>
              <SymbolPicker value={draft.defaultSymbol} onSelect={({ symbol }) => set({ defaultSymbol: symbol })} />
            </div>

            <div className="flex flex-col gap-2.5">
              <span className="text-sm font-medium text-ink">Saldo restante sin ruta</span>
              <ResidualEditor
                value={draft.fallbackResidual}
                onChange={(policy) => policy && set({ fallbackResidual: policy })}
              />
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-col gap-6 lg:sticky lg:top-6">
        <Card className="border-clay/30">
          <CardHeader>
            <CardTitle>Vista previa del redondeo</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <TextField
              label="Compra de ejemplo ($)"
              inputMode="decimal"
              value={exampleText}
              onChange={(event) => setExampleText(event.target.value)}
            />
            {preview ? (
              <dl className="grid grid-cols-2 gap-4">
                <Data label="Gasto redondeado">{formatCents(preview.roundedCents)}</Data>
                <Data label="Redondeo">{formatCents(preview.roundupCents)}</Data>
                <Data label="Monto fijo">{formatCents(preview.fixedCents)}</Data>
                <Data label="A invertir">{formatCents(preview.requiredCents)}</Data>
              </dl>
            ) : (
              <p className="text-sm text-muted-foreground">Ingresá montos válidos.</p>
            )}
            {example !== null && example > 0n && <DestinationPreview amountCents={example} />}
          </CardContent>
        </Card>

        <Button
          type="submit"
          size="lg"
          className="w-full"
          disabled={fixed === null || save.isPending || (needsRoute && !activeRouteId)}
        >
          {save.isPending ? "Guardando…" : "Guardar estrategia"}
        </Button>
      </div>
    </form>
  );
}

/** Server preview: uses the saved strategy, not the unsaved form. */
function DestinationPreview({ amountCents }: { amountCents: bigint }) {
  const merchants = useMerchants();
  const [merchantId, setMerchantId] = useState<string | null>(null);
  const preview = useQuery({
    ...previewQuery(amountCents, merchantId ?? ""),
    enabled: merchantId !== null,
  });

  return (
    <div className="flex flex-col gap-3 border-t border-border pt-4">
      <SelectField
        label="Destino según la estrategia guardada"
        placeholder="Elegí un comercio"
        items={(merchants.data?.items ?? []).map((item) => ({ value: item.id, label: item.name }))}
        value={merchantId}
        onChange={setMerchantId}
      />
      {preview.isError && <ErrorNote error={preview.error} />}
      {preview.data?.destinations.map((destination, index) => (
        <p key={index} className="flex items-center justify-between gap-3 text-sm">
          <span className="fig font-medium text-ink">{destination.symbol}</span>
          <span className="text-right text-xs text-muted-foreground">
            <span className="fig block text-sm text-ink">
              {formatCents(destination.amountCents)}
            </span>
            {INTENT_REASON_LABELS[destination.reason]}
          </span>
        </p>
      ))}
    </div>
  );
}
