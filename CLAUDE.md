# iol-roundup

App de inversión por redondeo sobre IOL (MVP de hackatón). Especificación completa: `docs/planning.md`. Estado y riesgos: `docs/status.md`.

## Stack y estructura

```
apps/web         Next.js (App Router), shadcn/ui, TanStack Query  (puerto 3000)
apps/api         NestJS, ESM, Vitest                              (puerto 3001)
packages/shared  schemas zod, tipos, cálculo de redondeo
packages/config  tsconfig y prettier compartidos
infra/           docker-compose (PostgreSQL)
```

## Reglas no negociables

1. Dinero en centavos `bigint`. Nunca `number` ni `float`.
2. Los schemas zod viven en `packages/shared`. Front y back los importan de ahí.
3. Todo movimiento de dinero pasa por el ledger (cada journal suma cero).
4. Las órdenes a IOL salen solo del módulo `execution`. El chat nunca ordena.
5. Componentes con shadcn (`pnpm dlx shadcn@latest add <componente>`). Fetching con TanStack Query y la fábrica `qk`.
6. Credenciales: se le piden a la persona. No leer `.env*`, no inventar claves, no reutilizar sesiones de la máquina.
7. La cuenta de IOL es real. Nunca llamar a IOL con credenciales ni enviar órdenes: los tests usan un `fetch` simulado (`apps/api/test/support/iol.ts`). `EXECUTION_MODE=iol-sim` solo lo activa la persona.

## Comandos

```bash
pnpm install
pnpm db:up      # PostgreSQL (requiere .env)
pnpm db:migrate # aplica las migraciones
pnpm db:seed    # catálogo de comercios (se puede repetir)
pnpm db:make-admin <email>
pnpm dev        # web y api
pnpm test       # unitarios, sin base de datos
pnpm --filter api test:e2e    # HTTP contra la base iol_roundup_test (la borra y recrea)
pnpm --filter api db:generate # nueva migración desde src/db/schema.ts
pnpm lint
pnpm build
```

## API

- Todo movimiento de dinero va dentro de `withUserLock` y pasa por `LedgerService.post`.
- Guard JWT global: `@Public()` lo desactiva, `@Roles('ADMIN')` lo restringe. Filtrar siempre por `CurrentUser().id`.
- Broker `external` (IOL): el envío se confirma como `SENDING` antes del `POST`; un resultado desconocido queda `UNCONFIRMED` y nunca se reenvía sin un admin.
- `apps/api/src/allocation` resuelve el destino; `apps/api/src/execution` ejecuta. Un intent `PENDING` tiene su dinero en `INVESTABLE`; `ORDERED` o `FAILED`, en `RESERVED`.
- Los jobs (pg-boss) releen el estado con el usuario bloqueado: repetirlos no hace nada. En tests e2e se ejecutan a mano (`queue(app).drain()`).
- Respuestas: `z.encode(schema, valor)`; el dinero viaja como string de centavos.
