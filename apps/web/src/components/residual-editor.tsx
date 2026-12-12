"use client";

import type { ResidualPolicy } from "@iol-roundup/shared";
import { useState } from "react";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { SymbolPicker } from "./symbol-picker";

type Choice = "INHERIT" | ResidualPolicy["mode"];

/** Leftover policy. `allowInherit` adds "follow the route" for leaf overrides. */
export function ResidualEditor({
  value,
  onChange,
  allowInherit = false,
}: {
  value: ResidualPolicy | undefined;
  onChange: (value: ResidualPolicy | undefined) => void;
  allowInherit?: boolean;
}) {
  // `TARGET` has no policy to report until a symbol is picked.
  const [picking, setPicking] = useState(false);
  const choice: Choice = picking ? "TARGET" : (value?.mode ?? "INHERIT");
  const options: [Choice, string][] = [
    ...(allowInherit ? ([["INHERIT", "Igual que la ruta"]] as [Choice, string][]) : []),
    ["NEXT_TRANSACTION", "Usar en la próxima compra"],
    ["TARGET", "Comprar algo concreto"],
  ];

  return (
    <div className="flex flex-col gap-2">
      <RadioGroup
        value={choice}
        onValueChange={(next) => {
          setPicking(next === "TARGET" && value?.mode !== "TARGET");
          if (next === "INHERIT") onChange(undefined);
          if (next === "NEXT_TRANSACTION") onChange({ mode: "NEXT_TRANSACTION" });
        }}
      >
        {options.map(([option, label]) => (
          <Label
            key={option}
            className="flex cursor-pointer items-center gap-3 rounded-md border border-border bg-background/40 px-3 py-2.5 font-normal transition-colors hover:bg-muted/50"
          >
            <RadioGroupItem value={option} />
            {label}
          </Label>
        ))}
      </RadioGroup>
      {choice === "TARGET" && (
        <SymbolPicker
          value={value?.mode === "TARGET" ? value.symbol : undefined}
          onSelect={({ symbol, market }) => {
            setPicking(false);
            onChange({ mode: "TARGET", symbol, market });
          }}
        />
      )}
    </div>
  );
}
