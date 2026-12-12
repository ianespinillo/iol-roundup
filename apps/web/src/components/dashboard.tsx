"use client";

import type { Route, RouteProposal } from "@iol-roundup/shared";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import {
  useActivateRoute,
  useCardBalance,
  useIolAccount,
  useRoutes,
} from "@/lib/api/hooks";
import { formatCents, formatUsdCents } from "@/lib/money";
import { ChatPanel } from "./chat-panel";
import { Data, ErrorNote, Loading } from "./feedback";
import { SelectField } from "./fields";
import { newDraft, type RouteDraft, RouteEditor } from "./route/route-editor";

type Selection =
  | { kind: "active" }
  | { kind: "route"; id: string }
  | { kind: "draft"; draft: RouteDraft; routeId?: string; nonce: number };

export function Dashboard() {
  const [selection, setSelection] = useState<Selection>({ kind: "active" });
  const nextNonce = selection.kind === "draft" ? selection.nonce + 1 : 0;

  const showProposal = ({ routeId, name, graph, residual }: RouteProposal) =>
    setSelection({
      kind: "draft",
      routeId,
      nonce: nextNonce,
      draft: { name, graph, residual, source: "CHAT" },
    });

  return (
    <div className="flex h-[calc(100vh-3.5rem)] min-h-[36rem] flex-col">
      <TopBar
        onActivate={() => setSelection({ kind: "active" })}
        onNew={() => setSelection({ kind: "draft", draft: newDraft(), nonce: nextNonce })}
      />
      <div className="min-h-0 flex-1">
        <ResizablePanelGroup orientation="horizontal">
          <ResizablePanel defaultSize="40%" minSize="25%">
            <ChatPanel
              onShowProposal={showProposal}
              onSavedRoute={(id) => setSelection({ kind: "route", id })}
            />
          </ResizablePanel>
          <ResizableHandle withHandle />
          <ResizablePanel defaultSize="60%" minSize="30%">
            <Canvas selection={selection} onSelect={setSelection} />
          </ResizablePanel>
        </ResizablePanelGroup>
      </div>
    </div>
  );
}

function TopBar({ onActivate, onNew }: { onActivate: () => void; onNew: () => void }) {
  const account = useIolAccount();
  const card = useCardBalance();
  const routes = useRoutes();
  const activate = useActivateRoute();
  const money = (cents: bigint | undefined) => (cents === undefined ? "…" : formatCents(cents));
  const usd = account.data?.balances.usd.availableCents.t0;

  return (
    <div className="flex flex-wrap items-center gap-4 border-b px-4 py-2 text-sm">
      <dl className="flex flex-wrap gap-4">
        <Data label="Saldo de la tarjeta">{money(card.data?.spendableCents)}</Data>
        <Data label="ARS disponible (IOL)">{money(account.data?.balances.ars.availableCents.t0)}</Data>
        <Data label="USD disponible (IOL)">{usd === undefined ? "…" : formatUsdCents(usd)}</Data>
        <Data label="Tenencia IOL">{money(account.data?.totalMarketValueCents)}</Data>
      </dl>
      {account.isError && <span className="text-xs text-destructive">IOL sin conexión</span>}
      <div className="ml-auto flex flex-wrap items-center gap-2">
        <SelectField
          placeholder="Ruta activa"
          items={(routes.data?.items ?? []).map((route) => ({ value: route.id, label: route.name }))}
          value={routes.data?.items.find((route) => route.isActive)?.id ?? null}
          onChange={(id) => activate.mutate(id, { onSuccess: onActivate })}
        />
        <Button size="sm" variant="outline" onClick={onNew}>
          Nueva ruta
        </Button>
        <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/compras" />}>
          Hacer compras
        </Button>
        <Button size="sm" nativeButton={false} render={<Link href="/operar" />}>
          Operar
        </Button>
      </div>
    </div>
  );
}

function Canvas({
  selection,
  onSelect,
}: {
  selection: Selection;
  onSelect: (selection: Selection) => void;
}) {
  const routes = useRoutes();
  if (routes.isError && !routes.data) return <ErrorNote error={routes.error} />;
  if (!routes.data) return <Loading />;
  const items = routes.data.items;
  const saved = (route: Route) => onSelect({ kind: "route", id: route.id });

  if (selection.kind === "draft") {
    const route = items.find((item) => item.id === selection.routeId);
    return (
      <RouteEditor
        key={`draft:${selection.nonce}:${route?.version}`}
        route={route}
        draft={selection.draft}
        panel="overlay"
        onSaved={saved}
        onDiscard={() => onSelect({ kind: "active" })}
      />
    );
  }

  const route =
    (selection.kind === "route" ? items.find((item) => item.id === selection.id) : undefined) ??
    items.find((item) => item.isActive) ??
    items[0];
  return (
    <RouteEditor
      key={route ? `${route.id}:${route.version}` : "empty"}
      route={route}
      panel="overlay"
      onSaved={saved}
    />
  );
}
