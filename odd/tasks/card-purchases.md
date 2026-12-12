# Hacer compras: demo card with the round-up funded by IOL

Branch: `feat/mvp`. Delivery: `ask-on-risk`. Tests: Vitest (`pnpm test`, `pnpm --filter api test:e2e`).

## Specs

- S1: "FUe un error nuestro borrar el saldo de mentira(el que no es de IOL) que es de la tarjeta ya que el de IOL no se puede usar para eso. [...] la tarjeta tiene dinero falso y con ese dinero hace las compras, el redondeo que sale [...] lo vamos a sacar del dinero de IOL [...] en ars y dolares disponibles solo aparezca el dinero de IOL [...] un apartado de 'Hacer las compras' donde vamos a simular las compras con la tarjeta con cada empresa [...] las compras sean con pesos [...] cada tienda separada en un cuadrado como si botones de seleccion se tratase y luego se paga como si fuera en la tienda propia. NO muestres un saldo del banco, haz que el usuario tiene todo el que necesite."
- S2: the card keeps its own fake balance. It pays the purchase; it is separate from IOL.
- S3: the round-up is funded by the IOL account, not by the card. The visible ARS/USD available is the real IOL balance.
- S4: a "Hacer compras" screen with one square button per store, purchases in ARS, and a store-like checkout.
- S5: no bank balance and no money declines: the demo card is auto-funded and always has enough. The card's daily limit is not enforced in this mode.

## Tasks

- T1: config `CARD_DEMO_UNLIMITED` (default true), funding breakdown `iolCents`, purchase engine: auto-fund the card and fund the round-up from IOL — done
- T2: e2e test for the unlimited card (no funds → approved, IOL-funded round-up) — done
- T3: web: `Hacer compras` store grid + checkout, card balance component, dashboard/tarjeta/nav — done
- T4: docs + Engram mirror + checks — in progress

## Log

- L1 (2026-12-12): the user's request quoted in S1.
- The previous change had removed the demo wallet; this feature restores it as the card balance and keeps it separate from IOL.
- Backend: `PurchaseService` auto-funds `SPENDABLE` from the system `FUNDING` account when the demo card cannot pay; the round-up posts `FUNDING -required`, `CARRY_OVER -carryIn`, `INVESTABLE +required+carryIn` and records `iolCents`. The planning 5.1 coverage path remains when `CARD_DEMO_UNLIMITED=false` (tests).
- The simulator guard now allows `DEMO_MODE` or `CARD_DEMO_UNLIMITED`; the user's environment has no `DEMO_MODE`, so the card mode enables the purchases.
- Live check (paper, no real order): card balance 0 → purchase $1.350,40 approved, round-up $49,60 funded from IOL (`iolCents` 4960), card balance after $100.000 (the demo buffer), destination MCD.
- Tests: 171 unit, 159 e2e; web build includes `/compras`; lint passes.
