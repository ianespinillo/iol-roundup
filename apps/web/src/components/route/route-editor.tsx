"use client";

import type { ResidualPolicy, Route, RouteGraph, RouteSource } from "@iol-roundup/shared";
import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useActivateRoute, useSaveRoute } from "@/lib/api/hooks";
import { autoLayout, type Positions, savedPositions } from "@/lib/canvas-layout";
import {
  connect,
  effectiveWeights,
  emptyGraph,
  graphIssues,
  nodeName,
  setPercent,
} from "@/lib/graph-edit";
import { residualLabel } from "@/lib/labels";
import { NodeProperties } from "./node-properties";
import { RouteCanvas } from "./route-canvas";

export interface RouteDraft {
  name: string;
  source: RouteSource;
  graph: RouteGraph;
  residual: ResidualPolicy;
}

export const newDraft = (): RouteDraft => ({
  name: "Nueva ruta",
  source: "MANUAL",
  graph: emptyGraph(),
  residual: { mode: "NEXT_TRANSACTION" },
});

interface State extends RouteDraft {
  positions: Positions;
}

function initialState(source: Route | RouteDraft): State {
  const { name, source: origin, graph, residual } = source;
  const saved = "canvasState" in source ? savedPositions(source.canvasState) : {};
  return {
    name,
    source: origin,
    graph,
    residual,
    positions: { ...autoLayout(graph), ...saved },
  };
}

/**
 * Canvas plus actions for a saved route, a new draft, or a proposed change to a
 * saved route (both props). Mount it with a `key` that changes with the route id
 * and version, so server changes replace local state.
 */
export function RouteEditor({
  route,
  draft,
  panel,
  showWeights = false,
  onSaved,
  onDiscard,
}: {
  route?: Route;
  draft?: RouteDraft;
  /** Where the properties of the selected node appear. */
  panel: "sheet" | "overlay";
  showWeights?: boolean;
  onSaved?: (route: Route) => void;
  onDiscard?: () => void;
}) {
  const [initial] = useState(() => initialState(route ?? draft ?? newDraft()));
  const [state, setState] = useState<State>(() => {
    if (!route || !draft) return initial;
    const { name, graph, residual } = draft;
    return {
      ...initial,
      name,
      graph,
      residual,
      positions: { ...autoLayout(graph), ...savedPositions(route.canvasState) },
    };
  });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const save = useSaveRoute();
  const activate = useActivateRoute();

  const issues = graphIssues(state.graph);
  const dirty = state !== initial;
  const selected = state.graph.nodes.find((node) => node.id === selectedId);
  const canSave = issues.length === 0 && state.name.trim().length > 0 && !save.isPending;

  const patch = (change: Partial<State>) => setState((current) => ({ ...current, ...change }));
  const restructure = (graph: RouteGraph, nextSelected: string | null) => {
    patch({ graph, positions: autoLayout(graph) });
    setSelectedId(nextSelected);
  };

  const persist = (then?: (saved: Route) => void) => {
    const { positions, ...rest } = state;
    // `mutateAsync` still resolves if the new version remounts this editor.
    save
      .mutateAsync({
        current: route && { id: route.id, version: route.version },
        route: { ...rest, name: rest.name.trim(), status: "SAVED", canvasState: { positions } },
      })
      .then((saved) => {
        toast.success("Ruta guardada.");
        then?.(saved);
        onSaved?.(saved);
      })
      // The hook already reported it.
      .catch(() => {});
  };

  const properties = selected && (
    <NodeProperties
      key={selected.id}
      graph={state.graph}
      node={selected}
      onStructure={restructure}
      onChange={(graph) => patch({ graph })}
    />
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b p-2">
        <Input
          aria-label="Nombre de la ruta"
          className="w-48"
          maxLength={80}
          value={state.name}
          onChange={(event) => patch({ name: event.target.value })}
        />
        {(!route || draft) && <Badge variant="secondary">Borrador</Badge>}
        {route?.isActive && <Badge>Activa</Badge>}
        <div className="ml-auto flex flex-wrap gap-2">
          <Button size="sm" disabled={!canSave || (Boolean(route) && !dirty)} onClick={() => persist()}>
            Guardar
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={activate.isPending || (dirty || !route ? !canSave : route.isActive)}
            onClick={() => {
              if (route && !dirty) activate.mutate(route.id);
              else persist((saved) => activate.mutate(saved.id));
            }}
          >
            Activar
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!dirty && !(onDiscard && (!route || draft))}
            onClick={() => {
              if (onDiscard && (!route || draft)) onDiscard();
              else {
                setState(initial);
                setSelectedId(null);
              }
            }}
          >
            Descartar borrador
          </Button>
          <Button size="sm" variant="outline" onClick={() => patch({ positions: autoLayout(state.graph) })}>
            Auto-ordenar
          </Button>
        </div>
      </div>

      {issues.length > 0 && (
        <ul role="status" className="border-b p-2 text-xs text-destructive">
          {issues.map((issue, index) => (
            <li key={index}>{issue}</li>
          ))}
        </ul>
      )}

      <div className="relative min-h-80 flex-1">
        <div className="absolute inset-0">
          <RouteCanvas
            graph={state.graph}
            positions={state.positions}
            residual={state.residual}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onMove={(id, position) =>
              setState((current) => ({
                ...current,
                positions: { ...current.positions, [id]: position },
              }))
            }
            onConnect={(from, to) => {
              const graph = connect(state.graph, from, to);
              if (graph) restructure(graph, null);
              else toast.error("Esa conexión rompe el árbol de la ruta.");
            }}
            onPercent={(id, percent) =>
              setState((current) => ({ ...current, graph: setPercent(current.graph, id, percent) }))
            }
            onResidual={(residual) => patch({ residual })}
          />
        </div>
        {panel === "overlay" && selected && (
          <div className="absolute top-2 right-2 bottom-2 w-64 overflow-y-auto rounded-lg border bg-card p-3 shadow-md">
            <div className="mb-2 flex items-center justify-between">
              <p className="truncate font-medium">{nodeName(selected)}</p>
              <Button size="sm" variant="ghost" onClick={() => setSelectedId(null)}>
                Cerrar
              </Button>
            </div>
            {properties}
          </div>
        )}
      </div>

      {panel === "sheet" && (
        <Sheet open={Boolean(selected)} onOpenChange={(open) => !open && setSelectedId(null)}>
          <SheetContent>
            <SheetHeader>
              <SheetTitle>{selected ? nodeName(selected) : ""}</SheetTitle>
            </SheetHeader>
            <div className="overflow-y-auto px-4 pb-4">{properties}</div>
          </SheetContent>
        </Sheet>
      )}

      {showWeights && (
        <div className="max-h-56 overflow-y-auto border-t p-2">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Instrumento</TableHead>
                <TableHead>Peso efectivo</TableHead>
                <TableHead>Saldo restante</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {effectiveWeights(state.graph).map((leaf) => (
                <TableRow key={leaf.id}>
                  <TableCell>{leaf.symbol}</TableCell>
                  <TableCell>{leaf.weight}</TableCell>
                  <TableCell>{residualLabel(leaf.residual ?? state.residual)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
