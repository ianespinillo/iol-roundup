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
- T5: docs + Engram + checks — in progress

## Log

- `ROUNDUP_EXECUTION=iol-demo` (default) selects `IolDemoBroker`; `paper` uses `PaperBroker`. Tests set `paper`; the user's demo executes.
- The round-up order uses the order row id as `X-Idempotency-Key`; the status is read from the IOL operations.
- Live check (small purchase, no nominal): purchase registered, round-up 4,960 funded from IOL (`iolCents`), intent RESIDUAL, transaction SETTLED, wallet CARRY_OVER 4,960; the Portfolio shows it as accumulated. No real order was sent because the amount did not reach one nominal.
- The first real round-up order is not verified yet; the next purchase that reaches a nominal will use the demo account.
- Tests: 188 unit, 161 e2e, lint and build pending/seen.
