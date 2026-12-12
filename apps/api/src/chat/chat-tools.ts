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

const proposeInput = routeProposalSchema.omit({ routeId: true });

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
    'Show the user a new route as a draft on the canvas. Nothing is saved.',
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
}

export interface ToolOutcome extends Omit<ToolResult, 'id'> {
  proposal?: RouteProposal;
}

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
    const proposal = parse(routeProposalSchema, candidate);
    await this.market.requireKnown(routeReferences(proposal));
    context.draft = proposal;
    return {
      content:
        'Shown to the user as a draft. It is not saved until they save it.',
      isError: false,
      proposal,
    };
  }
}
