"use client";

import type { Route, RouteProposal } from "@iol-roundup/shared";
import { LayoutGrid, Plus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { useActivateRoute, useRoutes } from "@/lib/api/hooks";
import { ChatPanel } from "./chat-panel";
import { ErrorNote, Loading } from "./feedback";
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
    <div className="flex h-full min-h-[36rem] flex-col">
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
  const routes = useRoutes();
  const activate = useActivateRoute();

  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3 sm:px-6">
      <div className="min-w-0">
        <h1 className="text-lg font-semibold leading-tight tracking-[-0.02em] text-ink">
          Inicio
        </h1>
        <p className="text-xs text-muted-foreground">
          Tu asistente y tu ruta activa, lado a lado.
        </p>
      </div>
      <div className="ml-auto flex flex-wrap items-center gap-2">
        <SelectField
          placeholder="Ruta activa"
          items={(routes.data?.items ?? []).map((route) => ({ value: route.id, label: route.name }))}
          value={routes.data?.items.find((route) => route.isActive)?.id ?? null}
          onChange={(id) => activate.mutate(id, { onSuccess: onActivate })}
        />
        <Button size="sm" variant="outline" onClick={onNew}>
          <Plus className="size-4" aria-hidden />
          Nueva ruta
        </Button>
        <Button size="sm" nativeButton={false} render={<Link href="/compras" />}>
          <LayoutGrid className="size-4" aria-hidden />
          Hacer compras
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
