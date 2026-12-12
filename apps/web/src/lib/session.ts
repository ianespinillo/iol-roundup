/**
 * The JWT lives in a cookie so that Server Components can prefetch with it.
 * The API itself only reads the `Authorization` header.
 */
export const TOKEN_COOKIE = 'iol_token';

const listeners = new Set<() => void>();

export function readToken(): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp(`(?:^|; )${TOKEN_COOKIE}=([^;]*)`));
  return match ? decodeURIComponent(match[1]!) : null;
}

function write(value: string, maxAge: number) {
  document.cookie = `${TOKEN_COOKIE}=${value}; Path=/; Max-Age=${maxAge}; SameSite=Lax`;
  for (const listener of listeners) listener();
}

export const writeToken = (token: string) => write(encodeURIComponent(token), 7 * 86_400);
export const clearToken = () => write('', 0);

export function subscribeToken(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
