# iol-roundup

App de inversión por redondeo sobre IOL (MVP de hackatón). Especificación completa: `docs/planning.md`.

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

## Comandos

```bash
pnpm install
pnpm db:up      # PostgreSQL (requiere .env)
pnpm dev        # web y api
pnpm test
pnpm lint
pnpm build
```

Las migraciones se agregan en la Etapa 1, junto con el ORM.
