import { Injectable } from '@nestjs/common';
import {
  idSchema,
  marketSchema,
  portfolioSchema,
  residualPolicySchema,
  type RouteProposal,
  routeProposalSchema,
  strategySchema,
  symbolSchema,
} from '@iol-roundup/shared';
import { z } from 'zod';
import { ApiException } from '../common/api-exception.js';
import type { ToolDefinition, ToolResult } from '../llm/llm-provider.js';
import { MarketService } from '../market/market.service.js';
import { PortfolioService } from '../portfolio/portfolio.service.js';
import { routeReferences, RoutesService } from '../routes/routes.service.js';
import { StrategiesService } from '../strategies/strategies.service.js';

const noInput = z.object({});

const proposeInput = routeProposalSchema.extend({
  save: z
    .boolean()
    .optional()
    .describe('Set true only after the user gave permission to save this route'),
});

const routeId = idSchema
  .optional()
  .describe('A saved route of the user; omit to edit the current draft');

const updateNodesInput = z.object({
  routeId,
  updates: z
    .array(
      z.object({
        nodeId: z.string(),
        percent: z.number().int().min(0).max(100).optional(),
        label: z.string().max(80).optional(),
        symbol: symbolSchema.optional(),
        market: marketSchema.optional(),
        residual: residualPolicySchema.optional(),
      }),
    )
    .min(1)
    .describe('Change every affected sibling at once so they still add to 100'),
});

const residualInput = z.object({ routeId, residual: residualPolicySchema });

function definition(
  name: string,
  description: string,
  input: z.ZodType,
): ToolDefinition {
  const { $schema: _schema, ...schema } = z.toJSONSchema(input, {
    io: 'input',
  });
  return {
    name,
    description,
    inputSchema: schema as ToolDefinition['inputSchema'],
  };
}

export const LOCAL_TOOLS: ToolDefinition[] = [
  definition(
    'get_user_portfolio',
    "The user's own positions, valued at the last price. Amounts in centavos.",
    noInput,
  ),
  definition(
    'get_user_strategy',
    "The user's rounding strategy and saved routes.",
    noInput,
  ),
  definition(
    'propose_route',
    'Show the user a route as a draft. Set save=true only after the user gave explicit permission to create or update it.',
    proposeInput,
  ),
  definition(
    'update_route_node',
    'Change nodes of the draft or of a saved route and show the new draft.',
    updateNodesInput,
  ),
  definition(
    'set_route_residual',
    'Change the leftover policy of the draft or of a saved route.',
    residualInput,
  ),
];

/** A problem the model can act on. */
class ToolError extends Error {}

export interface ToolContext {
  userId: string;
  /** Last route proposed in the conversation; tools replace it. */
  draft: RouteProposal | null;
  /** The latest user message is an explicit yes. */
  confirmed: boolean;
}

export interface ToolOutcome extends Omit<ToolResult, 'id'> {
  proposal?: RouteProposal;
  saved?: { id: string; name: string };
}

const ROUTE_TOOLS = new Set([
  'propose_route',
  'update_route_node',
  'set_route_residual',
]);

const formatIssues = (issues: { path: PropertyKey[] | string; message: string }[]) =>
  issues
    .map(({ path, message }) => {
      const at = Array.isArray(path) ? path.join('.') : path;
      return `${at}: ${message}`;
    })
    .join('; ');

function parse<Schema extends z.ZodType>(
  schema: Schema,
  value: unknown,
): z.output<Schema> {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  throw new ToolError(formatIssues(parsed.error.issues));
}

/*
 * The chat's own tools, always for the authenticated user. None writes: a route
 * change is only a draft, and nothing here reaches the execution engine.
 */
@Injectable()
export class ChatTools {
  constructor(
    private readonly portfolio: PortfolioService,
    private readonly strategies: StrategiesService,
    private readonly routes: RoutesService,
    private readonly market: MarketService,
  ) {}

  async run(
    context: ToolContext,
    name: string,
    input: unknown,
  ): Promise<ToolOutcome> {
    if (ROUTE_TOOLS.has(name) && !context.confirmed) {
      return {
        content:
          'Ask the user for explicit permission to create or modify the route and wait for a yes. Do not call this tool again until they confirm.',
        isError: true,
      };
    }
    try {
      return await this.dispatch(context, name, input);
    } catch (error) {
      if (error instanceof ToolError) {
        return { content: error.message, isError: true };
      }
      if (error instanceof ApiException) {
        const body = error.getResponse() as {
          message: string;
          issues?: { path: string; message: string }[];
        };
        return {
          content: body.issues ? formatIssues(body.issues) : body.message,
          isError: true,
        };
      }
      throw error;
    }
  }

  private async dispatch(
    context: ToolContext,
    name: string,
    input: unknown,
  ): Promise<ToolOutcome> {
    const { userId } = context;
    switch (name) {
      case 'get_user_portfolio':
        return this.data(
          z.encode(portfolioSchema, await this.portfolio.get(userId)),
        );
      case 'get_user_strategy': {
        const saved = await this.routes.list(userId);
        return this.data({
          strategy: z.encode(
            strategySchema,
            await this.strategies.get(userId),
          ),
          routes: saved.map(({ id, name, isActive, graph, residual }) => ({
            id,
            name,
            isActive,
            graph,
            residual,
          })),
        });
      }
      case 'propose_route':
        return this.propose(context, parse(proposeInput, input));
      case 'update_route_node': {
        const { routeId, updates } = parse(updateNodesInput, input);
        const base = await this.base(context, routeId);
        const nodes = base.graph.nodes.map((node) => ({ ...node }));
        for (const { nodeId, ...changes } of updates) {
          const node = nodes.find((candidate) => candidate.id === nodeId);
          if (!node) throw new ToolError(`unknown node "${nodeId}"`);
          Object.assign(node, changes);
        }
        return this.propose(context, {
          ...base,
          graph: { ...base.graph, nodes },
        });
      }
      case 'set_route_residual': {
        const { routeId, residual } = parse(residualInput, input);
        const base = await this.base(context, routeId);
        return this.propose(context, { ...base, residual });
      }
      default:
        throw new ToolError(`unknown tool ${name}`);
    }
  }

  private data(value: unknown): ToolOutcome {
    return { content: JSON.stringify(value), isError: false };
  }

  /** The route an edit starts from; `RoutesService.get` checks ownership. */
  private async base(
    { userId, draft }: ToolContext,
    routeId: string | undefined,
  ): Promise<RouteProposal> {
    if (routeId && routeId !== draft?.routeId) {
      const { name, graph, residual } = await this.routes.get(userId, routeId);
      return { routeId, name, graph, residual };
    }
    if (!draft) throw new ToolError('there is no route draft to change yet');
    return draft;
  }

  /** Validates the tree and its symbols before the user sees it. */
  private async propose(
    context: ToolContext,
    candidate: unknown,
  ): Promise<ToolOutcome> {
    const { save, ...rest } = parse(proposeInput, candidate);
    const proposal = parse(routeProposalSchema, rest);
    await this.market.requireKnown(routeReferences(proposal));
    context.draft = proposal;
    if (!save) {
      return {
        content:
          'Shown to the user as a draft. Ask for permission before saving it.',
        isError: false,
        proposal,
      };
    }
    const saved = await this.persist(context.userId, proposal);
    return {
      content: `Saved route ${saved.id}.`,
      isError: false,
      proposal,
      saved,
    };
  }

  /** Creates or replaces the route after the user gave permission. */
  private async persist(
    userId: string,
    proposal: RouteProposal,
  ): Promise<{ id: string; name: string }> {
    if (proposal.routeId) {
      const current = await this.routes.get(userId, proposal.routeId);
      const updated = await this.routes.update(userId, proposal.routeId, {
        name: proposal.name,
        graph: proposal.graph,
        residual: proposal.residual,
        source: current.source,
        status: 'SAVED',
        canvasState: current.canvasState,
        version: current.version,
      });
      return { id: updated.id, name: updated.name };
    }
    const created = await this.routes.create(userId, {
      name: proposal.name,
      graph: proposal.graph,
      residual: proposal.residual,
      source: 'CHAT',
      status: 'SAVED',
      canvasState: null,
    });
    return { id: created.id, name: created.name };
  }
}
