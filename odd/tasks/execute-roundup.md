# Ejecutar el redondeo y mostrar invertido/acumulado

Branch: `feat/mvp`. Delivery: `ask-on-risk`. Tests: Vitest (`pnpm test`, `pnpm --filter api test:e2e`).

## Specs

- S1: "cuando se hace una compra la diferencia de redondeo y/o el monto fijo de compra sean con el dinero de IOL demo y se ejecuten realmente en la cuenta demo".
- S2: "ese dinero se vea reflejado en portafolio [...] mostrar tanto el dinero que esta invertido como el que esta acumulado por si no se realizo la inversion todavia."
- S3: "registra las compras en el apartado 'Movimientos'."
- S4: "en el apartado 'Estrategias' cuando se elige 'Porcentaje al comercio' o 'Solo Rutas' que se elija que ruta se esta usando, cual es la que se encuentra activa."

## Tasks

- T1: `ROUNDUP_EXECUTION` (`iol-demo` default, `paper` to simulate); the round-up uses the IOL demo account via the new API — done
- T2: Portafolio shows Investido / Acumulado / Total and the accumulated breakdown + earmarks — done
- T3: Movimientos has a Compras tab (local purchases) and a Cuenta IOL tab — done
- T4: Estrategia shows and activates the route for `MERCHANT_PERCENT` / `ROUTE_ONLY` — done
- T5: docs + Engram + checks — done

## Log

- `ROUNDUP_EXECUTION=iol-demo` (default) selects `IolDemoBroker`; `paper` uses `PaperBroker`. Tests set `paper`; the user's demo executes.
- The round-up order uses the order row id as `X-Idempotency-Key`; the status is read from the IOL operations.
- Root cause found: the execution planned with the **old API quote** (prices ~10x); every intent got quantity 0 and stayed RESIDUAL, so no order existed and IOL did not change. Also the demo was following `byma` market hours, so the order would queue on the weekend.
- Fix: the execution now plans with the **new IOL API quote** (`ROUNDUP_EXECUTION=iol-demo`), the demo defaults to `MARKET_HOURS=always`, and `IOL_MAX_ORDER_CENTS` defaults to ARS 10M for the demo.
- Verified live: purchase with fixed $50.000 → order **25040** MCD 2 at $21.009,20, FILLED. IOL ARS dropped to $9.957.771,51 and `/positions` returned 1 MCD ($41.801,40). The order row and the `operations` list show it.
- Tests: 188 unit, 161 e2e, lint and build pass. The demo account now has a real MCD position.
