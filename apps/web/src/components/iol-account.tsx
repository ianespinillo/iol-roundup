"use client";

import { useIolAccount } from "@/lib/api/hooks";
import { formatCents, formatUsdCents } from "@/lib/money";
import { Data, ErrorNote, Loading } from "./feedback";

/** Real balances of the IOL account (planning 2.1: one omnibus account). */
export function IolAccountBalances() {
  const account = useIolAccount();
  if (account.isError) return <ErrorNote error={account.error} />;
  if (!account.data) return <Loading />;
  const { ars, usd } = account.data.balances;
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <Data label="ARS disponible">{formatCents(ars.availableCents.t0)}</Data>
      <Data label="ARS total">{formatCents(ars.totalsCents.t0)}</Data>
      <Data label="USD disponible">{formatUsdCents(usd.availableCents.t0)}</Data>
      <Data label="Tenencia en IOL">{formatCents(account.data.totalMarketValueCents)}</Data>
    </dl>
  );
}
