"use client";

import "@xyflow/react/dist/style.css";
import {
  Background,
  Controls,
  Handle,
  type Node,
  type OnNodesChange,
  type NodeProps,
  Position,
  ReactFlow,
} from "@xyflow/react";
import type { ResidualPolicy, RouteGraph, RouteNode } from "@iol-roundup/shared";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { NODE_WIDTH, type Positions } from "@/lib/canvas-layout";
import { childSums, nodeName, ROOT_ID } from "@/lib/graph-edit";
import { residualLabel } from "@/lib/labels";
import { ResidualEditor } from "../residual-editor";

type TreeData = {
  node: RouteNode;
  sum: number | undefined;
  onPercent: (id: string, percent: number) => void;
};
type ResidualData = {
  residual: ResidualPolicy;
  onResidual: (residual: ResidualPolicy) => void;
};
type TreeNode = Node<TreeData, "tree">;
type ResidualNode = Node<ResidualData, "residual">;

function TreeNodeView({ data: { node, sum, onPercent }, selected }: NodeProps<TreeNode>) {
  const broken = sum === undefined ? node.type !== "instrument" : sum !== 100;
  return (
    <div
      className={`rounded-lg border bg-card p-3 text-sm shadow-[var(--shadow-tile)] ${
        selected ? "border-ink ring-2 ring-accent/30" : "border-border"
      }`}
      style={{ width: NODE_WIDTH }}
    >
      {node.type !== "root" && <Handle type="target" position={Position.Top} />}
      <p className="truncate text-sm font-medium text-ink">{nodeName(node)}</p>
      {node.type !== "root" && (
        <label className="nodrag mt-1 flex items-center gap-1 text-xs text-muted-foreground">
          <Input
            type="number"
            min={0}
            max={100}
            aria-label={`Porcentaje de ${nodeName(node)}`}
            className="fig h-7 w-20"
            value={node.percent}
            // Editing in place must not open the properties panel.
            onClick={(event) => event.stopPropagation()}
            onChange={(event) => onPercent(node.id, event.target.valueAsNumber)}
          />
          %
        </label>
      )}
      {node.type === "instrument" && node.residual && (
        <p className="mt-1 text-xs text-muted-foreground">Resto: {residualLabel(node.residual)}</p>
      )}
      {(sum !== undefined || node.type !== "instrument") && (
        <p className={`fig mt-1 text-xs ${broken ? "text-destructive" : "text-muted-foreground"}`}>
          Hijos: {sum ?? 0} % de 100 %
        </p>
      )}
      {node.type !== "instrument" && <Handle type="source" position={Position.Bottom} />}
    </div>
  );
}

function ResidualNodeView({ data: { residual, onResidual } }: NodeProps<ResidualNode>) {
  return (
    <Popover>
      <PopoverTrigger
        render={<Button variant="outline" className="nodrag nopan h-auto flex-col items-start rounded-lg py-2" />}
      >
        <span className="text-sm font-medium">Saldo restante</span>
        <span className="text-xs text-muted-foreground">{residualLabel(residual)}</span>
      </PopoverTrigger>
      <PopoverContent>
        <ResidualEditor value={residual} onChange={(next) => next && onResidual(next)} />
      </PopoverContent>
    </Popover>
  );
}

const nodeTypes = { tree: TreeNodeView, residual: ResidualNodeView };

export function RouteCanvas({
  graph,
  positions,
  residual,
  selectedId,
  onSelect,
  onMove,
  onConnect,
  onPercent,
  onResidual,
}: {
  graph: RouteGraph;
  positions: Positions;
  residual: ResidualPolicy;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onMove: (id: string, position: { x: number; y: number }) => void;
  onConnect: (from: string, to: string) => void;
  onPercent: (id: string, percent: number) => void;
  onResidual: (residual: ResidualPolicy) => void;
}) {
  // React Flow measures nodes; controlled nodes have to hand the sizes back.
  const [sizes, setSizes] = useState<Record<string, { width: number; height: number }>>({});
  const sums = childSums(graph);
  const root = positions[ROOT_ID] ?? { x: 0, y: 0 };

  const nodes: (TreeNode | ResidualNode)[] = [
    ...graph.nodes.map((node): TreeNode => ({
      id: node.id,
      type: "tree",
      position: positions[node.id] ?? { x: 0, y: 0 },
      measured: sizes[node.id],
      selected: node.id === selectedId,
      data: { node, sum: sums.get(node.id), onPercent },
    })),
    {
      id: "__residual",
      type: "residual",
      position: { x: root.x + NODE_WIDTH + 30, y: root.y },
      measured: sizes.__residual,
      draggable: false,
      connectable: false,
      selectable: false,
      data: { residual, onResidual },
    },
  ];

  const onNodesChange: OnNodesChange<TreeNode | ResidualNode> = (changes) => {
    for (const change of changes) {
      if (change.type === "position" && change.position) onMove(change.id, change.position);
      if (change.type === "dimensions" && change.dimensions) {
        const { id, dimensions } = change;
        setSizes((current) => ({ ...current, [id]: dimensions }));
      }
    }
  };

  return (
    <ReactFlow
      nodes={nodes}
      edges={graph.edges.map((edge) => ({
        id: `${edge.from}-${edge.to}`,
        source: edge.from,
        target: edge.to,
      }))}
      nodeTypes={nodeTypes}
      onNodesChange={onNodesChange}
      onNodeClick={(_event, node) => node.type === "tree" && onSelect(node.id)}
      onPaneClick={() => onSelect(null)}
      onConnect={({ source, target }) => onConnect(source, target)}
      // Deleting goes through the properties panel, which keeps the tree whole.
      deleteKeyCode={null}
      fitView
      fitViewOptions={{ maxZoom: 1 }}
    >
      <Background color="var(--rule-strong)" gap={18} size={1} />
      <Controls showInteractive={false} />
    </ReactFlow>
  );
}
