# iol-roundup

Cada compra con una tarjeta simulada se redondea hacia arriba y la diferencia se invierte en IOL según la estrategia de la persona usuaria. Stack: Next.js, NestJS, PostgreSQL.

> Solo para la demo del hackatón, contra el simulador de IOL. La cuenta ómnibus no es apta para producción (ver planning, sección 2).

## Arranque

1. `cp env.example .env` y completar los valores.
2. `pnpm install`
3. `pnpm db:up`
4. `pnpm dev` (web en `:3000`, api en `:3001`)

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
| 1 | Usuarios, tarjeta, billetera | Pendiente |
| 2 | Compras y redondeo | Pendiente |
| 3 | Estrategias, rutas, asignación | Pendiente |
| 4 | Ejecución en IOL y subledger | Pendiente |
| 5 | Chat con LLM y MCP | Pendiente |
| 6 | Front funcional | Pendiente |
| 7 | Endurecimiento para la demo | Pendiente |
| 8 | Estética | Pendiente |

## Puntos a resolver en el planning

| # | Punto | Antes de |
|---|---|---|
| 1 | 5.1, tabla: en la fila de $1.400 el faltante es $400,00, no $399,60. | Etapa 2 |
| 2 | 5.1: `CARRY_OVER` se suma como `carry_in` y también figura como fuente para cubrir `required`. Así puede contarse dos veces. | Etapa 2 |
| 3 | 4.1: `dni_hash` debería ser un HMAC con clave; un hash simple de un DNI se rompe por fuerza bruta. | Etapa 1 |
| 4 | 11: proveedor de LLM y ETF por defecto. | Etapa 3 y 5 |

Especificación completa: [`docs/planning.md`](docs/planning.md).
