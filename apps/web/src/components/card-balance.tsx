"use client";

import { useCardBalance } from "@/lib/api/hooks";
import { formatCents } from "@/lib/money";
import { Data, ErrorNote, Loading } from "./feedback";

/** The demo card's money: it is separate from the real IOL account. */
export function CardBalance() {
  const balances = useCardBalance();
  if (balances.isError) return <ErrorNote error={balances.error} />;
  if (!balances.data) return <Loading />;
  return (
    <Data label="Saldo de la tarjeta">{formatCents(balances.data.spendableCents)}</Data>
  );
}
