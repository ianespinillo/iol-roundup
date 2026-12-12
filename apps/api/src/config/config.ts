import { symbolSchema } from '@iol-roundup/shared';
import { z } from 'zod';

export const APP_CONFIG = Symbol('APP_CONFIG');

export interface AppConfig {
  databaseUrl: string;
  jwtSecret: string;
  dataEncryptionKey: Buffer;
  executionMode: 'paper';
  demoMode: boolean;
  webOrigin: string;
  port: number;
  defaultSymbol: string;
  /** Set only when the three credentials are present; read-only use. */
  iol?: { baseUrl: string; username: string; password: string };
  /** `byma` queues orders outside exchange hours. */
  marketHours: 'always' | 'byma';
}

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
    .default('paper')
    .refine(
      (mode) => mode === 'paper',
      'EXECUTION_MODE=iol-sim is disabled until the IOL simulator is confirmed; use paper',
    ),
  DEMO_MODE: z.enum(['true', 'false']).default('false'),
  WEB_ORIGIN: z.url().default('http://localhost:3000'),
  PORT: z.coerce.number().int().min(1).max(65_535).default(3001),
  DEFAULT_SYMBOL: symbolSchema.default('SPY'),
  IOL_API_BASE_URL: z.url().optional(),
  IOL_USERNAME: z.string().optional(),
  IOL_PASSWORD: z.string().optional(),
  MARKET_HOURS: z.enum(['always', 'byma']).default('always'),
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
  return {
    databaseUrl: values.DATABASE_URL,
    jwtSecret: values.JWT_SECRET,
    dataEncryptionKey: decodeKey(values.DATA_ENCRYPTION_KEY) as Buffer,
    executionMode: 'paper',
    demoMode: values.DEMO_MODE === 'true',
    webOrigin: values.WEB_ORIGIN,
    port: values.PORT,
    defaultSymbol: values.DEFAULT_SYMBOL,
    iol:
      values.IOL_API_BASE_URL && values.IOL_USERNAME && values.IOL_PASSWORD
        ? {
            baseUrl: values.IOL_API_BASE_URL,
            username: values.IOL_USERNAME,
            password: values.IOL_PASSWORD,
          }
        : undefined,
    marketHours: values.MARKET_HOURS,
  };
}
