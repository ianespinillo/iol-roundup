import { Inject, Injectable } from '@nestjs/common';
import {
  canvasStateSchema,
  type createRouteRequestSchema,
  residualPolicySchema,
  type Route,
  routeGraphSchema,
  type updateRouteRequestSchema,
} from '@iol-roundup/shared';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { z } from 'zod';
import { ApiException } from '../common/api-exception.js';
import { DB, type Db } from '../db/db.js';
import { routes, strategies } from '../db/schema.js';
import { withUserLock } from '../db/user-lock.js';
import { MarketService, type SymbolReference } from '../market/market.service.js';

type RouteInput = z.output<typeof createRouteRequestSchema>;
type RouteRow = typeof routes.$inferSelect;

const notFound = () =>
  new ApiException(404, 'ROUTE_NOT_FOUND', 'Route not found');

/** Every instrument a route names, with the field that names it. */
export function routeReferences({
  graph,
  residual,
}: Pick<RouteInput, 'graph' | 'residual'>): SymbolReference[] {
  const found: SymbolReference[] = [];
  if (residual.mode === 'TARGET') {
    found.push({ ...residual, path: 'residual.symbol' });
  }
  for (const node of graph.nodes) {
    if (node.type !== 'instrument') continue;
    const path = `graph.nodes.${node.id}`;
    found.push({ ...node, path: `${path}.symbol` });
    if (node.residual?.mode === 'TARGET') {
      found.push({ ...node.residual, path: `${path}.residual.symbol` });
    }
  }
  return found;
}

@Injectable()
export class RoutesService {
  constructor(
    @Inject(DB) private readonly db: Db,
    private readonly market: MarketService,
  ) {}

  async list(userId: string): Promise<Route[]> {
    const rows = await this.db
      .select()
      .from(routes)
      .where(eq(routes.userId, userId))
      .orderBy(asc(routes.createdAt), asc(routes.id));
    const active = await this.activeId(userId);
    return rows.map((row) => this.toRoute(row, active));
  }

  async get(userId: string, id: string): Promise<Route> {
    const [row] = await this.db
      .select()
      .from(routes)
      .where(this.owned(userId, id));
    if (!row) throw notFound();
    return this.toRoute(row, await this.activeId(userId));
  }

  async create(userId: string, input: RouteInput): Promise<Route> {
    await this.market.requireKnown(routeReferences(input));
    const [row] = await this.db
      .insert(routes)
      .values({ userId, ...input })
      .returning();
    return this.toRoute(row!, await this.activeId(userId));
  }

  /** Optimistic concurrency: only the current `version` may be replaced. */
  async update(
    userId: string,
    id: string,
    { version, ...input }: z.output<typeof updateRouteRequestSchema>,
  ): Promise<Route> {
    await this.get(userId, id);
    await this.market.requireKnown(routeReferences(input));
    const [row] = await this.db
      .update(routes)
      .set({ ...input, version: sql`${routes.version} + 1` })
      .where(and(this.owned(userId, id), eq(routes.version, version)))
      .returning();
    if (!row) {
      throw new ApiException(
        409,
        'VERSION_CONFLICT',
        'The route changed since you read it',
      );
    }
    return this.toRoute(row, await this.activeId(userId));
  }

  async activate(userId: string, id: string): Promise<Route> {
    await withUserLock(this.db, userId, async (tx) => {
      const [row] = await tx
        .select({ id: routes.id })
        .from(routes)
        .where(this.owned(userId, id));
      if (!row) throw notFound();
      await tx
        .update(strategies)
        .set({ activeRouteId: id })
        .where(eq(strategies.userId, userId));
    });
    return this.get(userId, id);
  }

  /** Purchases keep their own snapshot, so history is unaffected. */
  async remove(userId: string, id: string): Promise<void> {
    const removed = await withUserLock(this.db, userId, (tx) =>
      tx
        .delete(routes)
        .where(this.owned(userId, id))
        .returning({ id: routes.id }),
    );
    if (removed.length === 0) throw notFound();
  }

  private owned(userId: string, id: string) {
    return and(eq(routes.id, id), eq(routes.userId, userId));
  }

  private async activeId(userId: string): Promise<string | null> {
    const [row] = await this.db
      .select({ id: strategies.activeRouteId })
      .from(strategies)
      .where(eq(strategies.userId, userId));
    return row?.id ?? null;
  }

  private toRoute(row: RouteRow, activeId: string | null): Route {
    return {
      id: row.id,
      name: row.name,
      source: row.source,
      status: row.status,
      graph: routeGraphSchema.parse(row.graph),
      residual: residualPolicySchema.parse(row.residual),
      canvasState: canvasStateSchema.nullable().parse(row.canvasState),
      version: row.version,
      isActive: row.id === activeId,
      createdAt: row.createdAt.toISOString(),
    };
  }
}
