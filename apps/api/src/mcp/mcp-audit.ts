import { Inject, Injectable } from '@nestjs/common';
import { DB, type Db } from '../db/db.js';
import { mcpToolCalls } from '../db/schema.js';

export const MCP_AUDIT = Symbol('MCP_AUDIT');

export interface McpAuditEntry {
  userId: string;
  sessionId: string;
  tool: string;
  input: unknown;
  output: unknown;
  durationMs: number;
  error: string | null;
}

export interface McpAudit {
  record(entry: McpAuditEntry): Promise<void>;
}

@Injectable()
export class DbMcpAudit implements McpAudit {
  constructor(@Inject(DB) private readonly db: Db) {}

  async record(entry: McpAuditEntry): Promise<void> {
    await this.db.insert(mcpToolCalls).values(entry);
  }
}
