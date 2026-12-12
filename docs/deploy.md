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
   - **`LLM_API_KEY`**: la key de DeepSeek (sin ella el chat responde 503, el resto funciona).
   - Opcional, para datos y redondeo reales de IOL: `IOL_API_BASE_URL`, `IOL_USERNAME`, `IOL_PASSWORD` (y `IOL_ACCOUNT_BASE_URL` si usás otro host).
5. Esperá el primer deploy. El health check es **`/health`**.

Las migraciones y el seed corren solos en cada arranque. Para hacer admin a un usuario, abrí la **Shell** del servicio en Render y ejecutá:

```bash
node /app/api/dist/db/cli.js make-admin persona@ejemplo.com
```

## 2. Seguridad por defecto en Render

`render.yaml` deja la demo en modo seguro:

- `EXECUTION_MODE=paper`: no se envían órdenes reales a IOL.
- `ROUNDUP_EXECUTION=paper`: el redondeo se simula, no se manda a la cuenta demo.
- `IOL_SEND_ORDERS=false`.

Para que el redondeo vuelva a ir a la cuenta demo de IOL, cambiá en el dashboard:

```
ROUNDUP_EXECUTION=iol-demo
```

y cargá las credenciales de IOL. **IOL no es un simulador en esta integración: cada orden gasta dinero real.** No actives `EXECUTION_MODE=iol-sim` ni `IOL_SEND_ORDERS=true` sin leer `docs/status.md`.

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

Queda en `http://localhost:3000`; la base del compose escucha en `127.0.0.1:5433` para no chocar con la base de desarrollo. El seed y las migraciones corren al arrancar.

Para probar solo la imagen:

```bash
docker build -t iol-roundup .
```

## 5. Límites y mantenimiento

- El plan free de Render duerme el servicio por inactividad y la Postgres free tiene límites de duración/almacenamiento. Es un target de demo, no de producción.
- Un solo contenedor corre Next, Nest y nginx. Si el plan free se queda corto de memoria, subí el plan a `1c-2g` o separá web y API en dos servicios Docker.
- Cambiar `NEXT_PUBLIC_API_URL` requiere un **rebuild**, porque Next lo inlinea en el bundle del navegador.
- Las imágenes de las tiendas viven en `apps/web/public/merchants` y viajan en la imagen.
