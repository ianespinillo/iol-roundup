/** Pure edits over a route tree. Every function returns a new graph. */
import {
  leafWeights,
  type ResidualPolicy,
  type RouteGraph,
  type RouteNode,
  routeGraphSchema,
} from '@iol-roundup/shared';

export const ROOT_ID = 'root';

export function emptyGraph(): RouteGraph {
  return {
    nodes: [{ id: ROOT_ID, type: 'root', label: 'Bolsa de inversión' }],
    edges: [],
  };
}

export function childIds(graph: RouteGraph, id: string): string[] {
  return graph.edges.filter((edge) => edge.from === id).map((edge) => edge.to);
}

function percentOf(node: RouteNode | undefined): number {
  return node && node.type !== 'root' ? node.percent : 0;
}

/** Sum of the children percentages for every node that has children. */
export function childSums(graph: RouteGraph): Map<string, number> {
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const sums = new Map<string, number>();
  for (const { from, to } of graph.edges) {
    sums.set(from, (sums.get(from) ?? 0) + percentOf(nodes.get(to)));
  }
  return sums;
}

function nextId(graph: RouteGraph): string {
  const used = new Set(graph.nodes.map((node) => node.id));
  let index = 1;
  while (used.has(`n${index}`)) index += 1;
  return `n${index}`;
}

export type NewChild =
  | { type: 'bucket'; label: string }
  | { type: 'instrument'; symbol: string; market: string };

/** Adds a child that takes whatever percentage its siblings leave free. */
export function addChild(
  graph: RouteGraph,
  parentId: string,
  child: NewChild,
): { graph: RouteGraph; id: string } {
  const id = nextId(graph);
  const percent = Math.max(0, 100 - (childSums(graph).get(parentId) ?? 0));
  return {
    id,
    graph: {
      nodes: [...graph.nodes, { ...child, id, percent }],
      edges: [...graph.edges, { from: parentId, to: id }],
    },
  };
}

function subtree(graph: RouteGraph, id: string): Set<string> {
  const found = new Set<string>();
  const pending = [id];
  while (pending.length > 0) {
    const current = pending.pop()!;
    if (found.has(current)) continue;
    found.add(current);
    pending.push(...childIds(graph, current));
  }
  return found;
}

/** Removes a node and everything below it. The root stays. */
export function removeNode(graph: RouteGraph, id: string): RouteGraph {
  if (graph.nodes.find((node) => node.id === id)?.type === 'root') return graph;
  const gone = subtree(graph, id);
  return {
    nodes: graph.nodes.filter((node) => !gone.has(node.id)),
    edges: graph.edges.filter((edge) => !gone.has(edge.from) && !gone.has(edge.to)),
  };
}

/** Moves `to` under `from`. Returns `null` when that would break the tree. */
export function connect(graph: RouteGraph, from: string, to: string): RouteGraph | null {
  const parent = graph.nodes.find((node) => node.id === from);
  const child = graph.nodes.find((node) => node.id === to);
  if (!parent || !child) return null;
  if (child.type === 'root' || parent.type === 'instrument') return null;
  if (subtree(graph, to).has(from)) return null;
  return {
    nodes: graph.nodes,
    edges: [...graph.edges.filter((edge) => edge.to !== to), { from, to }],
  };
}

function mapNode(
  graph: RouteGraph,
  id: string,
  change: (node: RouteNode) => RouteNode,
): RouteGraph {
  return {
    nodes: graph.nodes.map((node) => (node.id === id ? change(node) : node)),
    edges: graph.edges,
  };
}

export function setPercent(graph: RouteGraph, id: string, value: number): RouteGraph {
  const percent = Math.min(100, Math.max(0, Math.trunc(value) || 0));
  return mapNode(graph, id, (node) =>
    node.type === 'root' ? node : { ...node, percent },
  );
}

export function setLabel(graph: RouteGraph, id: string, label: string): RouteGraph {
  return mapNode(graph, id, (node) => ({ ...node, label: label.slice(0, 80) }));
}

export function setSymbol(
  graph: RouteGraph,
  id: string,
  symbol: string,
  market: string,
): RouteGraph {
  return mapNode(graph, id, (node) =>
    node.type === 'instrument' ? { ...node, symbol, market, label: undefined } : node,
  );
}

/** `undefined` removes the override, so the leaf follows the route policy. */
export function setLeafResidual(
  graph: RouteGraph,
  id: string,
  residual: ResidualPolicy | undefined,
): RouteGraph {
  return mapNode(graph, id, (node) => {
    if (node.type !== 'instrument') return node;
    const next = { ...node, residual };
    if (!residual) delete next.residual;
    return next;
  });
}

export function nodeName(node: RouteNode): string {
  if (node.type === 'instrument') return node.label || node.symbol;
  return node.label || 'Grupo';
}

/** Spanish description of every broken rule; empty when the route can be saved. */
export function graphIssues(graph: RouteGraph): string[] {
  const issues: string[] = [];
  const sums = childSums(graph);
  for (const node of graph.nodes) {
    const sum = sums.get(node.id);
    if (sum === undefined) {
      if (node.type !== 'instrument') {
        issues.push(`"${nodeName(node)}" necesita al menos un instrumento.`);
      }
    } else if (sum !== 100) {
      issues.push(`Los hijos de "${nodeName(node)}" suman ${sum} % (deben sumar 100 %).`);
    }
  }
  if (issues.length === 0 && !routeGraphSchema.safeParse(graph).success) {
    issues.push('La estructura de la ruta no es válida.');
  }
  return issues;
}

/** `weight / scale` as a percentage text with up to two decimals. */
function percentText(weight: bigint, scale: bigint): string {
  const hundredths = (weight * 10_000n) / scale;
  const fraction = (hundredths % 100n).toString().padStart(2, '0').replace(/0+$/, '');
  return `${hundredths / 100n}${fraction ? `,${fraction}` : ''} %`;
}

export function effectiveWeights(graph: RouteGraph) {
  return leafWeights(graph).map(({ node, weight, scale }) => ({
    id: node.id,
    symbol: node.symbol,
    market: node.market,
    weight: percentText(weight, scale),
    /** Basis points, for bars and comparisons. */
    basisPoints: Number((weight * 10_000n) / scale),
    residual: node.residual,
  }));
}
