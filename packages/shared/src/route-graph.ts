/*
 * Rules of the route tree (planning 4.2). Shared so the canvas shows the same
 * errors and weights the API enforces.
 */
import type { RouteGraph, RouteNode } from './contracts/routes.js';

export interface GraphIssue {
  path: string;
  message: string;
}

export type InstrumentNode = Extract<RouteNode, { type: 'instrument' }>;

function childrenByNode(graph: RouteGraph): Map<string, string[]> {
  const children = new Map<string, string[]>();
  for (const { from, to } of graph.edges) {
    children.set(from, [...(children.get(from) ?? []), to]);
  }
  return children;
}

/** Every broken rule; an empty list means the graph is a valid route tree. */
export function validateRouteGraph(graph: RouteGraph): GraphIssue[] {
  const issues: GraphIssue[] = [];
  const add = (path: string, message: string) => issues.push({ path, message });

  const nodes = new Map<string, RouteNode>();
  for (const node of graph.nodes) {
    if (nodes.has(node.id)) add('nodes', `node id "${node.id}" is repeated`);
    nodes.set(node.id, node);
  }

  const roots = graph.nodes.filter((node) => node.type === 'root');
  if (roots.length !== 1) add('nodes', 'the graph needs exactly one root');

  const parents = new Map<string, number>();
  for (const { from, to } of graph.edges) {
    const missing = [from, to].find((id) => !nodes.has(id));
    if (missing !== undefined) {
      add('edges', `edge points to the unknown node "${missing}"`);
      continue;
    }
    parents.set(to, (parents.get(to) ?? 0) + 1);
  }
  for (const [id, count] of parents) {
    if (nodes.get(id)!.type === 'root') add('edges', 'the root cannot have a parent');
    else if (count > 1) add('edges', `node "${id}" must have only one parent`);
  }
  if (issues.length > 0) return issues;

  // With one parent per node, anything unreachable is an orphan or a cycle.
  const children = childrenByNode(graph);
  const reached = new Set<string>();
  const pending = [roots[0]!.id];
  while (pending.length > 0) {
    const id = pending.pop()!;
    reached.add(id);
    pending.push(...(children.get(id) ?? []));
  }

  for (const node of nodes.values()) {
    const path = `nodes.${node.id}`;
    if (!reached.has(node.id)) {
      add(path, `node "${node.id}" is not connected to the root`);
      continue;
    }
    const below = (children.get(node.id) ?? []).map((id) => nodes.get(id)!);
    if (below.length === 0) {
      if (node.type !== 'instrument') {
        add(path, `leaf "${node.id}" must be an instrument`);
      }
      continue;
    }
    if (node.type === 'instrument') {
      add(path, `instrument "${node.id}" cannot have children`);
      continue;
    }
    const total = below.reduce(
      (sum, child) => sum + ('percent' in child ? child.percent : 0),
      0,
    );
    if (total !== 100) {
      add(path, `the children of "${node.id}" add up to ${total}, not 100`);
    }
  }
  return issues;
}

export interface LeafWeight {
  node: InstrumentNode;
  /** Effective weight is `weight / scale`: the product of the percentages. */
  weight: bigint;
  scale: bigint;
}

/** Leaves of a valid graph with their effective weight, in node order. */
export function leafWeights(graph: RouteGraph): LeafWeight[] {
  const nodes = new Map(graph.nodes.map((node) => [node.id, node]));
  const children = childrenByNode(graph);
  const root = graph.nodes.find((node) => node.type === 'root');
  const found = new Map<string, { product: bigint; depth: number }>();
  const walk = (id: string, product: bigint, depth: number): void => {
    const below = children.get(id) ?? [];
    if (below.length === 0) {
      found.set(id, { product, depth });
      return;
    }
    for (const childId of below) {
      const child = nodes.get(childId)!;
      const percent = 'percent' in child ? BigInt(child.percent) : 100n;
      walk(childId, product * percent, depth + 1);
    }
  };
  if (root) walk(root.id, 1n, 0);

  // Every weight is expressed over the deepest scale, so they compare exactly.
  const deepest = Math.max(0, ...[...found.values()].map((leaf) => leaf.depth));
  const scale = 100n ** BigInt(deepest);
  return graph.nodes.flatMap((node) => {
    const leaf = found.get(node.id);
    return leaf && node.type === 'instrument'
      ? [{ node, weight: leaf.product * 100n ** BigInt(deepest - leaf.depth), scale }]
      : [];
  });
}

/**
 * Splits `total` cents by weight. The spare cents of the division go to the
 * heaviest leaf (planning 5.2) and empty shares are dropped.
 */
export function splitByWeight(
  total: bigint,
  leaves: LeafWeight[],
): (LeafWeight & { amountCents: bigint })[] {
  if (leaves.length === 0) return [];
  const shares = leaves.map((leaf) => ({
    ...leaf,
    amountCents: (total * leaf.weight) / leaf.scale,
  }));
  const assigned = shares.reduce((sum, share) => sum + share.amountCents, 0n);
  const heaviest = shares.reduce((best, share) =>
    share.weight > best.weight ? share : best,
  );
  heaviest.amountCents += total - assigned;
  return shares.filter((share) => share.amountCents > 0n);
}
