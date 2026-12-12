"use client";

import type { RouteGraph, RouteNode } from "@iol-roundup/shared";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  addChild,
  removeNode,
  setLabel,
  setLeafResidual,
  setPercent,
  setSymbol,
} from "@/lib/graph-edit";
import { residualLabel } from "@/lib/labels";
import { TextField } from "../fields";
import { ResidualEditor } from "../residual-editor";
import { SymbolPicker } from "../symbol-picker";

export function NodeProperties({
  graph,
  node,
  onStructure,
  onChange,
}: {
  graph: RouteGraph;
  node: RouteNode;
  /** Adding or removing nodes: the canvas is laid out again. */
  onStructure: (graph: RouteGraph, selectedId: string | null) => void;
  onChange: (graph: RouteGraph) => void;
}) {
  const [bucket, setBucket] = useState("");

  return (
    <div className="flex flex-col gap-3">
      {node.type !== "instrument" && (
        <TextField
          label="Nombre"
          value={node.label}
          maxLength={80}
          onChange={(event) => onChange(setLabel(graph, node.id, event.target.value))}
        />
      )}
      {node.type !== "root" && (
        <TextField
          label="Porcentaje"
          type="number"
          min={0}
          max={100}
          value={node.percent}
          onChange={(event) =>
            onChange(setPercent(graph, node.id, event.target.valueAsNumber))
          }
        />
      )}
      {node.type === "instrument" ? (
        <>
          <div className="flex items-center gap-2 text-sm">
            Símbolo
            <SymbolPicker
              value={node.symbol}
              onSelect={({ symbol, market }) => onChange(setSymbol(graph, node.id, symbol, market))}
            />
          </div>
          <Popover>
            <PopoverTrigger render={<Button variant="outline" size="sm" />}>
              Sobrescribir saldo restante
              {node.residual ? `: ${residualLabel(node.residual)}` : ""}
            </PopoverTrigger>
            <PopoverContent>
              <ResidualEditor
                allowInherit
                value={node.residual}
                onChange={(next) => onChange(setLeafResidual(graph, node.id, next))}
              />
            </PopoverContent>
          </Popover>
        </>
      ) : (
        <div className="flex flex-col gap-2 border-t pt-3">
          <div className="flex items-center gap-2 text-sm">
            Agregar instrumento
            <SymbolPicker
              placeholder="Buscar"
              onSelect={({ symbol, market }) => {
                const added = addChild(graph, node.id, { type: "instrument", symbol, market });
                onStructure(added.graph, node.id);
              }}
            />
          </div>
          <div className="flex items-end gap-2">
            <TextField
              label="Nuevo grupo"
              placeholder="Tecnología"
              maxLength={80}
              value={bucket}
              onChange={(event) => setBucket(event.target.value)}
            />
            <Button
              size="sm"
              variant="outline"
              disabled={!bucket.trim()}
              onClick={() => {
                const added = addChild(graph, node.id, { type: "bucket", label: bucket.trim() });
                setBucket("");
                onStructure(added.graph, added.id);
              }}
            >
              Agregar
            </Button>
          </div>
        </div>
      )}
      {node.type !== "root" && (
        <Button
          variant="destructive"
          size="sm"
          onClick={() => onStructure(removeNode(graph, node.id), null)}
        >
          Borrar nodo
        </Button>
      )}
    </div>
  );
}
