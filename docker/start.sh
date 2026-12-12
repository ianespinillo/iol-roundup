#!/usr/bin/env bash
set -euo pipefail

export ENV_FILE="${ENV_FILE:-none}"
export API_INTERNAL_URL="${API_INTERNAL_URL:-http://127.0.0.1:3001}"
export NODE_ENV="${NODE_ENV:-production}"

# Same-origin proxy: the browser never needs an absolute API host.
if [ -z "${WEB_ORIGIN:-}" ] && [ -n "${RENDER_EXTERNAL_URL:-}" ]; then
  export WEB_ORIGIN="$RENDER_EXTERNAL_URL"
fi

NGINX_PORT="${PORT:-10000}"

cd /app/api

echo "Applying migrations..."
attempt=1
until node dist/db/cli.js migrate; do
  if [ "$attempt" -ge 30 ]; then
    echo "Migrations failed after $attempt attempts; exiting." >&2
    exit 1
  fi
  echo "Database not ready (attempt $attempt); retrying in 3s..." >&2
  attempt=$((attempt + 1))
  sleep 3
done

echo "Seeding the merchant catalogue..."
node dist/db/cli.js seed

echo "Starting API on 3001..."
PORT=3001 node dist/main.js &
api_pid=$!

echo "Starting web on 3000..."
cd /app/web
PORT=3000 HOSTNAME=0.0.0.0 node apps/web/server.js &
web_pid=$!

sed "s/__PORT__/${NGINX_PORT}/g" /etc/nginx/nginx.conf.template > /etc/nginx/nginx.conf
echo "Starting nginx on ${NGINX_PORT}..."
nginx -g "daemon off;" &
nginx_pid=$!

term() {
  kill "$api_pid" "$web_pid" "$nginx_pid" 2>/dev/null || true
  wait 2>/dev/null || true
}
trap term INT TERM

# If any process dies, stop the others and let Render restart the service.
set +e
wait -n "$api_pid" "$web_pid" "$nginx_pid"
status=$?
set -e
term
exit "$status"
