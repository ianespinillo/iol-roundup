import { apiErrorSchema } from '@iol-roundup/shared';
import type { z } from 'zod';
import { clearToken, readToken } from '../session';

const publicApiUrl = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

/**
 * In the container the browser calls `/api` on the same origin (nginx proxies
 * it to the API), while Server Components need an absolute in-container URL.
 */
export const API_URL =
  typeof window === 'undefined'
    ? (process.env.API_INTERNAL_URL ?? publicApiUrl)
    : publicApiUrl;

export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly issues: { path: string; message: string }[] = [],
  ) {
    super(message);
    this.name = 'ApiRequestError';
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Already in JSON shape: money as strings. */
  body?: unknown;
  headers?: Record<string, string>;
  /** Server Components pass it; the browser reads the cookie. */
  token?: string | null;
  signal?: AbortSignal;
}

export async function apiFetch(path: string, options: RequestOptions = {}) {
  const { method = 'GET', body, headers = {}, signal } = options;
  const token = options.token === undefined ? readToken() : options.token;
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method,
      signal,
      headers: {
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new ApiRequestError(0, 'NETWORK', 'The API is unreachable');
  }
  if (response.ok) return response;

  const parsed = apiErrorSchema.safeParse(await response.json().catch(() => null));
  const error = parsed.success
    ? new ApiRequestError(
        response.status,
        parsed.data.code,
        parsed.data.message,
        parsed.data.issues,
      )
    : new ApiRequestError(response.status, 'UNKNOWN', response.statusText);
  if (error.code === 'UNAUTHENTICATED' && typeof document !== 'undefined') clearToken();
  throw error;
}

export async function apiJson<Schema extends z.ZodType>(
  schema: Schema,
  path: string,
  options?: RequestOptions,
): Promise<z.output<Schema>> {
  const response = await apiFetch(path, options);
  return schema.parse(await response.json()) as z.output<Schema>;
}
