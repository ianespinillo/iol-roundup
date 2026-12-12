// Read-only IOL spike: token, refresh and one quote. Never prints secrets and never places orders.
// Usage: node --env-file=.env scripts/iol-spike.mjs

const REQUIRED = ['IOL_API_BASE_URL', 'IOL_USERNAME', 'IOL_PASSWORD', 'IOL_ACCOUNT_NUMBER'];

const missing = REQUIRED.filter((name) => !process.env[name]?.trim());
if (missing.length) {
  console.error(`Missing variables: ${missing.join(', ')}`);
  process.exit(1);
}

let base;
try {
  base = new URL(process.env.IOL_API_BASE_URL.trim());
} catch {
  console.error('IOL_API_BASE_URL is not a valid URL');
  process.exit(1);
}
if (base.protocol !== 'https:' || !base.hostname.endsWith('.invertironline.com')) {
  console.error('Refusing to send credentials: the base URL is not https on invertironline.com');
  process.exit(1);
}
console.log(`base URL is the public production host: ${base.hostname === 'api.invertironline.com'}`);

async function requestToken(params) {
  const response = await fetch(new URL('/token', base), {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params),
    signal: AbortSignal.timeout(20_000),
  });
  const body = await response.json().catch(() => ({}));
  console.log(`POST /token (${params.grant_type}): HTTP ${response.status}`);
  if (!response.ok || !body.access_token) {
    console.error(`error: ${body.error ?? 'unknown'} ${body.error_description ?? ''}`);
    process.exit(1);
  }
  console.log(`  fields: ${Object.keys(body).join(', ')} | expires_in: ${body.expires_in}`);
  return body;
}

const first = await requestToken({
  grant_type: 'password',
  username: process.env.IOL_USERNAME.trim(),
  password: process.env.IOL_PASSWORD,
});
const token = await requestToken({ grant_type: 'refresh_token', refresh_token: first.refresh_token });

const symbol = process.env.DEFAULT_SYMBOL?.trim() || 'SPY';
const path = `/api/v2/bCBA/Titulos/${encodeURIComponent(symbol)}/Cotizacion`;
const response = await fetch(new URL(path, base), {
  headers: { authorization: `Bearer ${token.access_token}` },
  signal: AbortSignal.timeout(20_000),
});
console.log(`GET quote ${symbol}: HTTP ${response.status}`);
const quote = await response.json().catch(() => null);
if (!response.ok || !quote) process.exit(1);
const { ultimoPrecio, moneda, fechaHora, cantidadMinima, puntas } = quote;
console.log(JSON.stringify({ ultimoPrecio, moneda, fechaHora, cantidadMinima, bestBidAsk: puntas?.[0] }));
