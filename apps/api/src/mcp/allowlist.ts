import type { McpTool } from './mcp-connector.js';

/*
 * The MCP server is signed in as the omnibus account, so anything about that
 * account would show every user's money (planning 3.5). These are denied even
 * when listed. Spanish and English, matched anywhere in the name.
 */
const FORBIDDEN =
  /portfolio|portafolio|cartera|tenencia|position|posicion|balance|saldo|account|cuenta|profile|perfil|order|orden|operac|operation|movimiento|buy|sell|compr|vend|venta|suscri|subscri|rescat|redeem|transfer|extrac|withdraw|deposit/i;

/** Names the LLM API accepts. */
const NAME = /^[a-zA-Z0-9_-]{1,128}$/;

/** Default deny: listed, not about the account, and not declared as writing. */
export function isAllowedTool(
  tool: Pick<McpTool, 'name' | 'annotations'>,
  allowed: ReadonlySet<string>,
): boolean {
  return (
    allowed.has(tool.name) &&
    NAME.test(tool.name) &&
    !FORBIDDEN.test(tool.name) &&
    tool.annotations?.readOnlyHint !== false &&
    tool.annotations?.destructiveHint !== true
  );
}
