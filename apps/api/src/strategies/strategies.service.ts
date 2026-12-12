import { Inject, Injectable } from '@nestjs/common';
import {
  residualPolicySchema,
  routeGraphSchema,
  type Strategy,
  type StrategySnapshot,
} from '@iol-roundup/shared';
import { eq } from 'drizzle-orm';
import { APP_CONFIG, type AppConfig } from '../config/config.js';
import { DB, type Db, type DbExecutor } from '../db/db.js';
import { routes, strategies } from '../db/schema.js';

/** Read side of the strategy; editing belongs to the strategy endpoints. */
@Injectable()
export class StrategiesService {
  constructor(
    @Inject(DB) private readonly db: Db,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async createDefault(db: DbExecutor, userId: string): Promise<void> {
    await db.insert(strategies).values({
      userId,
      roundingLevel: 'CENTENA',
      fixedAmountCents: 0n,
      destinationMode: 'MERCHANT_FIRST',
      merchantPercent: 100,
      fallbackResidual: { mode: 'NEXT_TRANSACTION' },
      defaultSymbol: this.config.defaultSymbol,
    });
  }

  async get(userId: string, db: DbExecutor = this.db): Promise<Strategy> {
    const [row] = await db
      .select()
      .from(strategies)
      .where(eq(strategies.userId, userId));
    if (!row) throw new Error(`user ${userId} has no strategy`);
    return {
      roundingLevel: row.roundingLevel,
      fixedAmountCents: row.fixedAmountCents,
      destinationMode: row.destinationMode,
      merchantPercent: row.merchantPercent,
      fallbackResidual: residualPolicySchema.parse(row.fallbackResidual),
      defaultSymbol: row.defaultSymbol,
      activeRouteId: row.activeRouteId,
    };
  }

  /** The strategy and active route to freeze on a purchase. */
  async snapshot(userId: string, db: DbExecutor): Promise<StrategySnapshot> {
    const strategy = await this.get(userId, db);
    if (!strategy.activeRouteId) return { strategy, route: null };
    const [route] = await db
      .select()
      .from(routes)
      .where(eq(routes.id, strategy.activeRouteId));
    return {
      strategy,
      route: route
        ? {
            id: route.id,
            name: route.name,
            version: route.version,
            graph: routeGraphSchema.parse(route.graph),
            residual: residualPolicySchema.parse(route.residual),
          }
        : null,
    };
  }
}
