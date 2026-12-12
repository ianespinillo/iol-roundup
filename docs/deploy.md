# Deploy en Render

La app se despliega como **un solo servicio Docker** más una base **Render Postgres**:

```
Internet -> nginx ($PORT)
              ├── /api/*  -> API NestJS (127.0.0.1:3001)
              ├── /health -> API NestJS
              └── /*      -> Next.js (127.0.0.1:3000)
```

El navegador llama a la API en `/api` sobre el mismo origen, así que no hay CORS ni una URL de API que configurar en el build. `start.sh` aplica las migraciones, corre el seed de comercios (idempotente) y arranca los tres procesos.

## 1. Blueprint en Render

1. Subí el repo a GitHub.
2. En Render: **New > Blueprint**, elegí el repo y aplicá `render.yaml`.
3. Render crea `iol-roundup` (web, Docker) y `iol-roundup-db` (Postgres free).
4. Completá los secretos que pide el dashboard:
   - **`IOL_USERNAME`** e **`IOL_PASSWORD`**: las credenciales de la cuenta de IOL. Son obligatorias: con `EXECUTION_MODE=iol-sim` la API no arranca sin ellas.
   - **`LLM_API_KEY`**: la key de DeepSeek (sin ella el chat responde 503, el resto funciona).
5. Esperá el primer deploy. El health check es **`/health`**.

Las migraciones y el seed corren solos en cada arranque. Para hacer admin a un usuario, abrí la **Shell** del servicio en Render y ejecutá:

```bash
node /app/api/dist/db/cli.js make-admin persona@ejemplo.com
```

## 2. Modo IOL en Render (dinero real)

`render.yaml` ya queda en modo IOL:

- `EXECUTION_MODE=iol-sim`: Operar puede enviar órdenes reales.
- `IOL_SEND_ORDERS=true`: confirma el envío real.
- `ROUNDUP_EXECUTION=iol-demo`: el redondeo se manda a la cuenta IOL.
- `IOL_API_BASE_URL=https://api.invertironline.com`.

**IOL no es un simulador en esta integración: cada orden gasta dinero real de la cuenta configurada.** Para probar sin riesgo, bajá `IOL_MAX_ORDER_CENTS` en el dashboard (el valor va en centavos; por ejemplo `100000000` = ARS 1.000.000) o volvé al modo seguro:

```
EXECUTION_MODE=paper
IOL_SEND_ORDERS=false
ROUNDUP_EXECUTION=paper
```

El modo seguro se aplica sin rebuild: son variables de runtime.


## 3. Variables que genera Render

| Variable | Origen |
|---|---|
| `DATABASE_URL` | Render Postgres (internal connection string) |
| `JWT_SECRET` | `generateValue`, 256 bits en base64 |
| `DATA_ENCRYPTION_KEY` | `generateValue`, 256 bits en base64 (lo exige la API) |
| `ENV_FILE=none` | evita leer un `.env` dentro del contenedor |
| `PORT` | lo inyecta Render; nginx escucha ahí |
| `NEXT_PUBLIC_API_URL=/api` | build arg inlineado en el bundle web |
| `API_INTERNAL_URL=http://127.0.0.1:3001` | prefetch de Server Components |

`WEB_ORIGIN` se completa solo con `RENDER_EXTERNAL_URL`; no hace falta configurarlo.

## 4. Probar el contenedor localmente

Con el `.env` de la raíz (que ya tiene `JWT_SECRET` y `DATA_ENCRYPTION_KEY`):

```bash
docker compose -f docker-compose.prod.yml up --build
```

Queda en `http://localhost:3000`; la base del compose escucha en `127.0.0.1:5433` para no chocar con la base de desarrollo. El seed y las migraciones corren al arrancar. El compose local queda en `paper`: no manda órdenes reales. El modo IOL del blueprint es solo para Render.

Para probar solo la imagen:

```bash
docker build -t iol-roundup .
```

## 5. Límites y mantenimiento

- El plan free de Render duerme el servicio por inactividad y la Postgres free tiene límites de duración/almacenamiento. Es un target de demo, no de producción.
- Un solo contenedor corre Next, Nest y nginx. Si el plan free se queda corto de memoria, subí el plan a `1c-2g` o separá web y API en dos servicios Docker.
- Cambiar `NEXT_PUBLIC_API_URL` requiere un **rebuild**, porque Next lo inlinea en el bundle del navegador.
- Las imágenes de las tiendas viven en `apps/web/public/merchants` y viajan en la imagen.
