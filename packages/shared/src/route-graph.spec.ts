import { describe, expect, it } from 'vitest';
import { routeGraphSchema } from './contracts/routes.js';
import { leafWeights, splitByWeight, validateRouteGraph } from './route-graph.js';

const root = { id: 'root', type: 'root' as const, label: 'Bolsa de inversión' };
const bucket = (id: string, percent: number) => ({
  id,
  type: 'bucket' as const,
  label: id,
  percent,
});
const leaf = (id: string, symbol: string, percent: number) => ({
  id,
  type: 'instrument' as const,
  symbol,
  market: 'bCBA',
  percent,
});
const edge = (from: string, to: string) => ({ from, to });

/** The example of planning 4.2. */
const example = {
  nodes: [
    root,
    bucket('n1', 60),
    leaf('n2', 'AAPL', 50),
    leaf('n3', 'MELI', 50),
    leaf('n4', 'SPY', 40),
  ],
  edges: [
    edge('root', 'n1'),
    edge('n1', 'n2'),
    edge('n1', 'n3'),
    edge('root', 'n4'),
  ],
};

const messages = (graph: Parameters<typeof validateRouteGraph>[0]) =>
  validateRouteGraph(graph)
    .map((issue) => issue.message)
    .join(' | ');

describe('route graph rules (planning 4.2)', () => {
  it('accepts the documented example', () => {
    expect(validateRouteGraph(example)).toEqual([]);
    expect(routeGraphSchema.safeParse(example).success).toBe(true);
  });

  it('requires exactly one root', () => {
    expect(
      messages({ nodes: [leaf('a', 'SPY', 100)], edges: [] }),
    ).toMatch(/one root/);
    expect(
      messages({
        nodes: [...example.nodes, { ...root, id: 'root2' }],
        edges: example.edges,
      }),
    ).toMatch(/one root/);
  });

  it('rejects repeated ids and edges to unknown nodes', () => {
    expect(
      messages({ nodes: [...example.nodes, leaf('n4', 'KO', 0)], edges: example.edges }),
    ).toMatch(/repeated/);
    expect(
      messages({ nodes: example.nodes, edges: [...example.edges, edge('n1', 'zz')] }),
    ).toMatch(/unknown node/);
  });

  it('rejects a node with two parents', () => {
    expect(
      messages({ nodes: example.nodes, edges: [...example.edges, edge('root', 'n2')] }),
    ).toMatch(/one parent/);
  });

  it('rejects cycles, including ones away from the root', () => {
    expect(
      messages({ nodes: example.nodes, edges: [...example.edges, edge('n1', 'root')] }),
    ).toMatch(/root cannot have a parent/);
    expect(
      messages({
        nodes: [root, leaf('a', 'SPY', 100), bucket('b', 100), bucket('c', 100)],
        edges: [edge('root', 'a'), edge('b', 'c'), edge('c', 'b')],
      }),
    ).toMatch(/not connected to the root/);
  });

  it('requires the children of every node to add up to 100', () => {
    expect(
      messages({
        nodes: [root, leaf('a', 'SPY', 60), leaf('b', 'KO', 30)],
        edges: [edge('root', 'a'), edge('root', 'b')],
      }),
    ).toMatch(/add up to 90/);
  });

  it('requires instrument leaves', () => {
    expect(messages({ nodes: [root], edges: [] })).toMatch(/must be an instrument/);
    expect(
      messages({ nodes: [root, bucket('a', 100)], edges: [edge('root', 'a')] }),
    ).toMatch(/must be an instrument/);
    expect(
      messages({
        nodes: [root, leaf('a', 'SPY', 100), leaf('b', 'KO', 100)],
        edges: [edge('root', 'a'), edge('a', 'b')],
      }),
    ).toMatch(/cannot have children/);
    expect(routeGraphSchema.safeParse({ nodes: [root], edges: [] }).success).toBe(false);
  });
});

describe('effective weights', () => {
  const percents = (graph: typeof example) =>
    leafWeights(graph).map(({ node, weight, scale }) => [
      node.symbol,
      Number((weight * 100n) / scale),
    ]);

  it('multiplies the percentages along the path', () => {
    expect(percents(example)).toEqual([
      ['AAPL', 30],
      ['MELI', 30],
      ['SPY', 40],
    ]);
  });

  it('splits an amount and gives the spare cents to the heaviest leaf', () => {
    const shares = splitByWeight(101n, leafWeights(example));
    expect(shares.map((share) => [share.node.symbol, share.amountCents])).toEqual([
      ['AAPL', 30n],
      ['MELI', 30n],
      ['SPY', 41n],
    ]);
  });

  it('always adds up to the amount, without empty shares', () => {
    for (const total of [1n, 2n, 7n, 99n, 54_960n, 999_999_999_999_999n]) {
      const shares = splitByWeight(total, leafWeights(example));
      expect(shares.reduce((sum, share) => sum + share.amountCents, 0n)).toBe(total);
      expect(shares.every((share) => share.amountCents > 0n)).toBe(true);
    }
  });
});
