"use client";

import { MAX_OPERATION_CENTS } from "@iol-roundup/shared";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useTopUp } from "@/lib/api/hooks";
import { parsePesos } from "@/lib/money";
import { TextField } from "./fields";

export function TopUpForm({ onDone }: { onDone?: () => void }) {
  const topUp = useTopUp();
  const [text, setText] = useState("");
  const amount = parsePesos(text);
  const valid = amount !== null && amount > 0n && amount <= MAX_OPERATION_CENTS;

  return (
    <form
      className="flex items-end gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!valid) return;
        topUp.mutate(amount, {
          onSuccess: () => {
            setText("");
            onDone?.();
          },
        });
      }}
    >
      <TextField
        label="Monto a cargar ($)"
        inputMode="decimal"
        placeholder="10.000"
        value={text}
        onChange={(event) => setText(event.target.value)}
        error={text && !valid ? "Ingresá un monto válido." : undefined}
      />
      <Button type="submit" disabled={!valid || topUp.isPending}>
        Cargar saldo
      </Button>
    </form>
  );
}
