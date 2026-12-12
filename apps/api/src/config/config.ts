import { symbolSchema } from '@iol-roundup/shared';
import { z } from 'zod';

export const APP_CONFIG = Symbol('APP_CONFIG');

export interface AppConfig {
  databaseUrl: string;
  jwtSecret: string;
  dataEncryptionKey: Buffer;
  /** `iol-sim` sends real orders with real money to IOL. */
  executionMode: 'paper' | 'iol-sim';
  /** The second switch: both must be on to send an order. */
  sendOrders: boolean;
  /** A real order above this is never sent. */
  maxOrderCents: bigint;
  /** Demo card: it always has money for the purchase (auto-funded). */
  cardUnlimited: boolean;
  /** Where the round-up order goes: the IOL demo account or a paper fill. */
  roundupExecution: 'paper' | 'iol-demo';
  demoMode: boolean;
  webOrigin: string;
  port: number;
  defaultSymbol: string;
  /** Set only when the three credentials are present. */
  iol?: { baseUrl: string; username: string; password: string };
  /** Real account reads; set only when the username and password are present. */
  iolAccount?: { baseUrl: string; username: string; password: string };
  /** Unset without `LLM_API_KEY`: the API starts and the chat answers 503. */
  llm?: {
    provider: 'anthropic' | 'deepseek';
    apiKey: string;
    model: string;
  };
  /** Unset without `IOL_MCP_TOKEN`: the chat runs without market tools. */
  mcp?: { url: string; token: string; allowedTools: string[] };
  /** `byma` queues orders outside exchange hours. */
  marketHours: 'always' | 'byma';
}

export const DEFAULT_LLM_MODEL = 'claude-opus-5-5';
export const DEFAULT_DEEPSEEK_MODEL = 'deepseek-flash';

/** 32 bytes, as base64 or hex. */
function decodeKey(value: string): Buffer | undefined {
  if (/^[0-9a-fA-F]{64}$/.test(value)) return Buffer.from(value, 'hex');
  if (/^[A-Za-z0-9+/]{43}=$/.test(value)) return Buffer.from(value, 'base64');
  return undefined;
}

const envSchema = z.object({
  DATABASE_URL: z.string({ error: 'is required' }),
  JWT_SECRET: z
    .string({ error: 'is required' })
    .min(32, 'must have at least 32 characters'),
  DATA_ENCRYPTION_KEY: z
    .string({ error: 'is required' })
    .refine(
      (value) => decodeKey(value) !== undefined,
      'must be 32 bytes in base64 or hex',
    ),
  EXECUTION_MODE: z
    .enum(['paper', 'iol-sim'], { error: 'must be paper or iol-sim' })
    .default('paper'),
  IOL_SEND_ORDERS: z
    .enum(['true', 'false'], { error: 'must be true or false' })
    .default('false'),
  IOL_MAX_ORDER_CENTS: z
    .string()
    .regex(/^[1-9]\d{0,17}$/, 'must be a positive whole number of cents')
    .default('1000000000'),
  /** Demo card: the bank tops it up, so a purchase never fails for money. */
  CARD_DEMO_UNLIMITED: z.enum(['true', 'false']).default('true'),
  /** `iol-demo` sends the round-up to the IOL demo account; `paper` simulates. */
  ROUNDUP_EXECUTION: z.enum(['paper', 'iol-demo']).default('iol-demo'),
  DEMO_MODE: z.enum(['true', 'false']).default('false'),
  WEB_ORIGIN: z.url().default('http://localhost:3000'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3001),
  DEFAULT_SYMBOL: symbolSchema.default('SPY'),
  IOL_API_BASE_URL: z.url().optional(),
  /** Host of the newer API (balances, positions, activities). */
  IOL_ACCOUNT_BASE_URL: z.url().optional(),
  IOL_USERNAME: z.string().optional(),
  IOL_PASSWORD: z.string().optional(),
  MARKET_HOURS: z.enum(['always', 'byma']).optional(),
  LLM_PROVIDER: z
    .enum(['anthropic', 'deepseek'], { error: 'must be anthropic or deepseek' })
    .default('deepseek'),
  LLM_API_KEY: z.string().optional(),
  LLM_MODEL: z.string().optional(),
  IOL_MCP_URL: z.url().default('https://mcp.invertironline.com'),
  IOL_MCP_TOKEN: z.string().optional(),
  IOL_MCP_ALLOWED_TOOLS: z.string().default(''),
});

/** Reads and validates the environment. Error messages never include values. */
export function loadConfig(env: Record<string, string | undefined>): AppConfig {
  const present = Object.fromEntries(
    Object.entries(env).filter(([, value]) => value !== undefined && value !== ''),
  );
  const parsed = envSchema.safeParse(present);
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid configuration. ${problems}`);
  }
  const values = parsed.data;
  const iol =
    values.IOL_API_BASE_URL && values.IOL_USERNAME && values.IOL_PASSWORD
      ? {
          baseUrl: values.IOL_API_BASE_URL,
          username: values.IOL_USERNAME,
          password: values.IOL_PASSWORD,
        }
      : undefined;
  const iolAccount =
    values.IOL_USERNAME && values.IOL_PASSWORD
      ? {
          baseUrl:
            values.IOL_ACCOUNT_BASE_URL ?? 'https://api.iolinversiones.com',
          username: values.IOL_USERNAME,
          password: values.IOL_PASSWORD,
        }
      : undefined;
  const real = values.EXECUTION_MODE === 'iol-sim';
  if (real && (values.IOL_SEND_ORDERS !== 'true' || !iol)) {
    throw new Error(
      'Invalid configuration. EXECUTION_MODE=iol-sim sends real orders with real money: it also needs IOL_SEND_ORDERS=true, IOL_API_BASE_URL, IOL_USERNAME and IOL_PASSWORD. Use EXECUTION_MODE=paper otherwise.',
    );
  }
  return {
    databaseUrl: values.DATABASE_URL,
    jwtSecret: values.JWT_SECRET,
    dataEncryptionKey: decodeKey(values.DATA_ENCRYPTION_KEY) as Buffer,
    executionMode: values.EXECUTION_MODE,
    sendOrders: values.IOL_SEND_ORDERS === 'true',
    maxOrderCents: BigInt(values.IOL_MAX_ORDER_CENTS),
    cardUnlimited: values.CARD_DEMO_UNLIMITED === 'true',
    roundupExecution: values.ROUNDUP_EXECUTION,
    demoMode: values.DEMO_MODE === 'true',
    webOrigin: values.WEB_ORIGIN,
    port: values.PORT,
    defaultSymbol: values.DEFAULT_SYMBOL,
    iol,
    iolAccount,
    // IOL only takes orders while the exchange is open.
    // The demo round-up follows the IOL demo account, which trades around the
    // clock; `MARKET_HOURS=byma` still queues outside exchange hours.
    marketHours:
      values.MARKET_HOURS ??
      (values.ROUNDUP_EXECUTION === 'iol-demo'
        ? 'always'
        : real
          ? 'byma'
          : 'always'),
    llm: values.LLM_API_KEY
      ? {
          provider: values.LLM_PROVIDER,
          apiKey: values.LLM_API_KEY,
          model:
            values.LLM_MODEL ??
            (values.LLM_PROVIDER === 'deepseek'
              ? DEFAULT_DEEPSEEK_MODEL
              : DEFAULT_LLM_MODEL),
        }
      : undefined,
    mcp: values.IOL_MCP_TOKEN
      ? {
          url: values.IOL_MCP_URL,
          token: values.IOL_MCP_TOKEN,
          allowedTools: values.IOL_MCP_ALLOWED_TOOLS.split(',')
            .map((name) => name.trim())
            .filter(Boolean),
        }
      : undefined,
  };
}
