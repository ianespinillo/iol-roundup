import { z } from 'zod';
import { ROUTE_SOURCES, ROUTE_STATUSES } from '../enums.js';
import { validateRouteGraph } from '../route-graph.js';
import { idSchema, marketSchema, symbolSchema, timestampSchema } from './common.js';
import { residualPolicySchema } from './strategy.js';

/* Shapes; the tree rules (planning 4.2) live in `route-graph.ts`. */
const nodeId = z.string().min(1).max(64);
const percent = z.number().int().min(0).max(100);

export const routeNodeSchema = z.discriminatedUnion('type', [
  z.object({ id: nodeId, type: z.literal('root'), label: z.string().max(80) }),
  z.object({
    id: nodeId,
    type: z.literal('bucket'),
    label: z.string().max(80),
    percent,
  }),
  z.object({
    id: nodeId,
    type: z.literal('instrument'),
    label: z.string().max(80).optional(),
    symbol: symbolSchema,
    market: marketSchema,
    percent,
    /** Overrides the route policy for this leaf. */
    residual: residualPolicySchema.optional(),
  }),
]);
export type RouteNode = z.output<typeof routeNodeSchema>;

export const routeGraphSchema = z
  .object({
    nodes: z.array(routeNodeSchema).min(1).max(200),
    edges: z.array(z.object({ from: nodeId, to: nodeId })).max(400),
  })
  .superRefine((graph, context) => {
    for (const { path, message } of validateRouteGraph(graph)) {
      context.addIssue({ code: 'custom', path: path.split('.'), message });
    }
  });
export type RouteGraph = z.output<typeof routeGraphSchema>;

/** Node positions and zoom; opaque to the business logic. */
export const canvasStateSchema = z.record(z.string(), z.unknown());

/** `POST /routes` (body) */
export const createRouteRequestSchema = z.object({
  name: z.string().trim().min(1).max(80),
  source: z.enum(ROUTE_SOURCES),
  status: z.enum(ROUTE_STATUSES),
  graph: routeGraphSchema,
  residual: residualPolicySchema,
  canvasState: canvasStateSchema.nullable().optional(),
});
export type CreateRouteRequest = z.input<typeof createRouteRequestSchema>;

/** `PUT /routes/:id` (body). A stale `version` answers 409. */
export const updateRouteRequestSchema = createRouteRequestSchema.extend({
  version: z.number().int().min(1),
});
export type UpdateRouteRequest = z.input<typeof updateRouteRequestSchema>;

export const routeSchema = z.object({
  id: idSchema,
  name: z.string(),
  source: z.enum(ROUTE_SOURCES),
  status: z.enum(ROUTE_STATUSES),
  graph: routeGraphSchema,
  residual: residualPolicySchema,
  canvasState: canvasStateSchema.nullable(),
  version: z.number().int(),
  isActive: z.boolean(),
  createdAt: timestampSchema,
});
export type Route = z.output<typeof routeSchema>;

/** `GET /routes`. `GET /routes/:id` and `POST /routes/:id/activate` return `routeSchema`. */
export const routeListSchema = z.object({ items: z.array(routeSchema) });
