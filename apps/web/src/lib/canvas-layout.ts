/** Automatic tree layout for the route canvas. */
import { Graph, layout } from '@dagrejs/dagre';
import type { RouteGraph } from '@iol-roundup/shared';

export const NODE_WIDTH = 200;
export const NODE_HEIGHT = 110;

export type Positions = Record<string, { x: number; y: number }>;

export function autoLayout(graph: RouteGraph): Positions {
  const tree = new Graph();
  tree.setGraph({ rankdir: 'TB', nodesep: 30, ranksep: 60 });
  tree.setDefaultEdgeLabel(() => ({}));
  for (const node of graph.nodes) {
    tree.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
  }
  for (const edge of graph.edges) tree.setEdge(edge.from, edge.to);
  layout(tree);
  return Object.fromEntries(
    graph.nodes.map((node) => {
      const { x = 0, y = 0 } = tree.node(node.id) as { x?: number; y?: number };
      return [node.id, { x: x - NODE_WIDTH / 2, y: y - NODE_HEIGHT / 2 }];
    }),
  );
}

/** Reads saved positions from the opaque `canvasState`, ignoring bad data. */
export function savedPositions(canvasState: Record<string, unknown> | null): Positions {
  const raw = canvasState?.positions;
  if (typeof raw !== 'object' || raw === null) return {};
  return Object.fromEntries(
    Object.entries(raw).filter(
      (entry): entry is [string, { x: number; y: number }] =>
        typeof (entry[1] as { x?: unknown })?.x === 'number' &&
        typeof (entry[1] as { y?: unknown })?.y === 'number',
    ),
  );
}
