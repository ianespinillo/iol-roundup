# iol-roundup

App de inversión por redondeo sobre IOL. Cada compra con la tarjeta demo se redondea hacia arriba y la diferencia se invierte en la cuenta de IOL según la estrategia de la persona usuaria.

Monorepo: **Next.js** (web), **NestJS** (API), **PostgreSQL** y paquetes compartidos de contratos y cálculo.

> Demo de hackatón. La cuenta de IOL es **real**: en Render el modo IOL está activo y cada orden gasta dinero real. Leer [`docs/status.md`](docs/status.md) antes de operar.

## Requisitos

- Node.js 22
- pnpm 10.6.1 (`corepack enable` lo toma del `packageManager`)
- Docker y Docker Compose
- Una cuenta de IOL si vas a usar datos u órdenes reales

## Arranque local

```bash
cp env.example .env
pnpm install
pnpm db:up
pnpm db:migrate
pnpm db:seed
pnpm dev
```

Queda disponible en:

- Web: [http://localhost:3000](http://localhost:3000)
- API: [http://localhost:3001](http://localhost:3001)
- Health: [http://localhost:3001/health](http://localhost:3001/health)

Para detener: `Ctrl+C` y `pnpm db:down` (los datos de PostgreSQL se conservan).

### Secretos mínimos

Generá los dos secretos que la API valida al arrancar:

```bash
openssl rand -base64 32   # JWT_SECRET
openssl rand -base64 32   # DATA_ENCRYPTION_KEY
```

Completá en `.env`:

| Variable | Para qué |
|---|---|
| `DATABASE_URL` | Conexión a PostgreSQL |
| `JWT_SECRET` | Sesiones; mínimo 32 caracteres |
| `DATA_ENCRYPTION_KEY` | 32 bytes en base64 o hex |
| `WEB_ORIGIN` | Origen del front, por ejemplo `http://localhost:3000` |
| `LLM_PROVIDER` | `deepseek` (por defecto) o `anthropic` |
| `LLM_API_KEY` | Key del proveedor; sin ella el chat responde 503 |
| `IOL_API_BASE_URL` | `https://api.invertironline.com` para datos reales de IOL |
| `IOL_USERNAME`, `IOL_PASSWORD` | Credenciales de IOL |
| `IOL_ACCOUNT_BASE_URL` | Host de saldo/posiciones; por defecto `https://api.iolinversiones.com` |
| `EXECUTION_MODE` | `paper` (seguro) o `iol-sim` (órdenes reales) |
| `IOL_SEND_ORDERS` | `true` confirma el envío real; debe acompañar a `iol-sim` |
| `ROUNDUP_EXECUTION` | `paper` (simula) o `iol-demo` (manda el redondeo a IOL) |
| `IOL_MAX_ORDER_CENTS` | Tope por orden, en centavos |
| `CARD_DEMO_UNLIMITED` | `true` auto-fonda la tarjeta demo |
| `DEFAULT_SYMBOL` | Instrumento por defecto, hoy `SPY` |
| `MARKET_HOURS` | `always` o `byma` |

Referencia completa: [`env.example`](env.example). Nunca subas `.env` al repositorio.

## Modo seguro y modo IOL

El arranque local y el compose de Docker quedan en `paper`: no se manda ninguna orden.

Para operar contra IOL:

```env
EXECUTION_MODE=iol-sim
IOL_SEND_ORDERS=true
ROUNDUP_EXECUTION=iol-demo
IOL_API_BASE_URL=https://api.invertironline.com
IOL_USERNAME=...
IOL_PASSWORD=...
```

**IOL no es un simulador en esta integración: cada orden gasta dinero real.** Si `EXECUTION_MODE=iol-sim` no tiene `IOL_SEND_ORDERS=true` y las credenciales, la API no arranca. Para volver al modo seguro: `EXECUTION_MODE=paper`, `IOL_SEND_ORDERS=false`, `ROUNDUP_EXECUTION=paper`.

## Base de datos

- `pnpm db:up` levanta PostgreSQL con `infra/docker-compose.yml`.
- `pnpm db:migrate` aplica las migraciones (también compila `packages/shared`).
- `pnpm db:seed` carga el catálogo de comercios; se puede repetir.
- `pnpm db:make-admin <email>` da permisos de administración a un usuario ya registrado.

La suite e2e usa una base aparte cuyo nombre debe terminar en `_test` (por defecto `iol_roundup_test`). Docker Compose no la crea: hay que crearla una vez con las mismas credenciales del `.env`, por ejemplo con `createdb` o `psql`. En GitHub Actions la crea el servicio de PostgreSQL del workflow.

## Tests y chequeos

```bash
pnpm test                    # reglas y unidades
pnpm --filter api test:e2e   # API por HTTP contra la base _test
pnpm lint                    # ESLint / oxlint
pnpm build                   # shared + api + web
```

El workflow [`.github/workflows/ci.yml`](.github/workflows/ci.yml) corre instalación, tests unitarios, e2e con un servicio PostgreSQL, lint y build en cada push o pull request a `feat/mvp` o `main`.

## Docker local

```bash
docker compose -f docker-compose.prod.yml up --build
```

- Web en [http://localhost:3000](http://localhost:3000).
- La base del compose escucha en `127.0.0.1:5433` para no chocar con la de desarrollo.
- La imagen contiene Next, Nest y nginx; `start.sh` aplica migraciones, corre el seed y arranca los tres procesos.
- El compose local queda en `paper`: no manda órdenes reales.

## Deploy en Render

El blueprint [`render.yaml`](render.yaml) crea un servicio Docker y una base Render Postgres. Guía completa: [`docs/deploy.md`](docs/deploy.md).

En el dashboard de Render hay que cargar:

- `IOL_USERNAME` e `IOL_PASSWORD` (obligatorias en modo IOL).
- `LLM_API_KEY` para el chat.

El blueprint ya define `EXECUTION_MODE=iol-sim`, `IOL_SEND_ORDERS=true` y `ROUNDUP_EXECUTION=iol-demo`. El health check es `/health`. Render auto-despliega al pushear a `feat/mvp`; el workflow de GitHub verifica antes y, si configurás el secreto `RENDER_DEPLOY_HOOK_URL`, puede disparar el deploy después del CI (en ese caso desactivá `autoDeployTrigger` para no duplicar).

Para hacer admin en Render:

```bash
# Shell del servicio
node /app/api/dist/db/cli.js make-admin persona@ejemplo.com
```

## Estructura

```
apps/web          Next.js, TanStack Query, componentes shadcn y el rediseño Tilly
apps/api          NestJS, Drizzle, ledger, asignación y ejecución
packages/shared   Schemas zod, tipos y cálculo de redondeo
packages/config   tsconfig y prettier compartidos
infra             docker-compose de PostgreSQL local
docker            nginx y script de arranque de la imagen
Dockerfile        Imagen de producción (web + API + nginx)
render.yaml       Blueprint de Render
```

Reglas del proyecto:

- El dinero se guarda en centavos con `bigint`.
- Los schemas zod viven en `packages/shared`.
- Todo movimiento de dinero pasa por el ledger.
- Las órdenes salen solo del módulo `execution`.
- Las credenciales se cargan por variables de entorno; nunca se commitea `.env`.
- La cuenta de IOL es real: los tests usan dobles, nunca llaman a IOL.

## Qué incluye

- **Inicio**: chat con el LLM que arma rutas con permiso y renderiza Markdown (negrita, listas, código, tablas, links).
- **Hacer compras**: tarjeta demo, tiendas con logos reales o inventados, redondeo enviado a IOL y alerta al confirmar la compra.
- **Portafolio**: invertido, acumulado y distribución por instrumento.
- **Operar** (oculta en el menú): solo CEDEARs en pesos; las acciones sin CEDEAR no se ofrecen ni se pueden comprar.
- **Movimientos**, **Estrategia**, **Tarjeta**, **Onboarding** y **Administración**.
- UI con la paleta cálida y el sistema visual Tilly de Hallmark.

## Documentación

- [`docs/planning.md`](docs/planning.md): especificación del producto.
- [`docs/status.md`](docs/status.md): estado, riesgos y qué está probado.
- [`docs/deploy.md`](docs/deploy.md): deploy paso a paso en Render.
- [`odd/tasks/`](odd/tasks): decisiones y evidencia de cada bloque de trabajo.
