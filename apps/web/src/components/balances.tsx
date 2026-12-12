"use client";

import { useBalances } from "@/lib/api/hooks";
import { formatCents } from "@/lib/money";
import { Data, ErrorNote, Loading } from "./feedback";

export function Balances() {
  const balances = useBalances();
  if (balances.isError) return <ErrorNote error={balances.error} />;
  if (!balances.data) return <Loading />;
  const data = balances.data;
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      <Data label="Disponible para gastar">{formatCents(data.spendableCents)}</Data>
      <Data label="Para invertir">{formatCents(data.investableCents)}</Data>
      <Data label="Para invertir sin asignar">{formatCents(data.investableFreeCents)}</Data>
      <Data label="En órdenes">{formatCents(data.reservedCents)}</Data>
      <Data label="Para la próxima compra">{formatCents(data.carryOverCents)}</Data>
      <Data label="Reservado por símbolo">{formatCents(data.earmarkedCents)}</Data>
    </dl>
  );
}
