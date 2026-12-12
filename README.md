# iol-roundup

Cada compra con una tarjeta simulada se redondea hacia arriba y la diferencia se invierte en IOL según la estrategia de la persona usuaria. Stack: Next.js, NestJS, PostgreSQL.

> Solo para la demo del hackatón, contra el simulador de IOL. La cuenta ómnibus no es apta para producción (ver planning, sección 2).

## Arranque

1. `cp env.example .env` y completar los valores.
2. `pnpm install`
3. `pnpm db:up`
4. `pnpm db:migrate && pnpm db:seed`
5. `pnpm dev` (web en `:3000`, api en `:3001`)

`JWT_SECRET` pide al menos 32 caracteres y `DATA_ENCRYPTION_KEY` 32 bytes en base64 o hex (`openssl rand -base64 32`). `DEMO_MODE=true` habilita el simulador de POS. `EXECUTION_MODE` solo admite `paper`.

## Pruebas

| Comando | Qué corre | Necesita |
|---|---|---|
| `pnpm test` | Reglas puras | Nada |
| `pnpm --filter api test:e2e` | API por HTTP | PostgreSQL con la base `iol_roundup_test` (se borra en cada corrida) |

La base de pruebas no la crea docker-compose: hay que crearla una vez.

## Qué hace

| Bloque | Resumen |
|---|---|
| Dashboard | Chat con el MCP de IOL (solo lectura) + lienzo con el árbol de rutas. |
| Tarjeta | Emisión propia simulada, vinculada al DNI. |
| Ejecución | API REST de IOL, sin LLM. Subledger por persona usuaria. |

## Estado

| Etapa | Contenido | Estado |
|---|---|---|
| 0 | Base del monorepo | Hecha |
| 0 | Spike contra IOL (`docs/iol-spike.md`) | Parcial: login y cotización OK; falta confirmar el simulador |
| 1 | Usuarios, tarjeta, billetera | Hecha (api) |
| 2 | Compras y redondeo | Hecha (api) |
| 3 | Estrategias, rutas, asignación | Pendiente |
| 4 | Ejecución en IOL y subledger | Pendiente |
| 5 | Chat con LLM y MCP | Pendiente |
| 6 | Front funcional | Pendiente |
| 7 | Endurecimiento para la demo | Pendiente |
| 8 | Estética | Pendiente |

## Puntos a resolver en el planning

| # | Punto | Estado |
|---|---|---|
| 1 | 5.1, tabla: en la fila de $1.400 el faltante es $400,00, no $399,60. | Implementado con $400,00 |
| 2 | 5.1: `CARRY_OVER` figura como `carry_in` y como fuente de cobertura. | `carry_in` es solo lo que sobra después de cubrir |
| 3 | 4.1: `dni_hash` como hash simple se rompe por fuerza bruta. | Implementado como HMAC con clave |
| 4 | 11: proveedor de LLM y ETF por defecto. | Pendiente (hoy `DEFAULT_SYMBOL` = `SPY`) |

Diferencias con la sección 4.1: `users.role`, `transactions.user_id` (la clave de idempotencia es única por usuario), `decline_reason` y `shortfall_cents`.

Especificación completa: [`docs/planning.md`](docs/planning.md).
