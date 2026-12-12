# IOL account: real balance, positions and history

Branch: `feat/mvp`. Delivery: `ask-on-risk`. Tests: Vitest (`pnpm test`, `pnpm --filter api test:e2e`).

## Specs

- S1: "necesito poder ver el saldo de mi cuenta demo de IOL, no quiero un saldo hardcodeado, ni historial ni transacciones hardcodeadas, necesito pasar ya a todo IOL"
- S2 (scope chosen by the user): "Todo IOL" — saldo, posiciones, historial y transacciones visibles salen de la cuenta IOL real. La billetera/ledger ficticio deja de mostrarse como cuenta principal. La tarjeta y el redondeo quedan como demo, pero los números que se ven son de IOL.
- S3: nothing is fabricated. If IOL is not configured or unreachable, the account endpoints answer `503 IOL_NOT_CONFIGURED` / `502 IOL_UNAVAILABLE`; no fixture balance, positions or activities.
- S4: credentials come only from the environment and are never logged, printed or returned.
- S5: read-only for now. This change never sends an order; orders stay behind `EXECUTION_MODE=iol-sim` + `IOL_SEND_ORDERS=true`.

## Tasks

- T1: shared contracts (`iolAccountSchema`, `iolActivitySchema`) + config (`iolAccount`, new API base) — done
- T2: API client/service/controller/module for the new IOL API + unit and e2e tests — done (15 unit, 2 e2e)
- T3: web account view (dashboard, tarjeta, portafolio, movimientos) backed by the IOL account — done
- T4: docs (status, README, env.example) + Engram mirror + verification — in progress

## Log

- L1 (2026-12-12): "traete lo ultimo de engram y necesito poder ver el saldo de mi cuenta demo de IOL, no quiero un saldo hardcodeado, ni historial ni transacciones hardcodeadas, necesito pasar ya a todo IOL"
- L2 (2026-12-12): scope answer "Todo IOL (Recommended)".
- Probe (read-only, new API `https://api.iolinversiones.com` with the user's env credentials): auth 200; `/broker/accounts/AR/balances` 200 (ARS 10.000.000 T0, USD 10.000 T0); `/broker/accounts/AR/positions?valuation_currency=ARS` 200 (0 positions); `/broker/accounts/activities` 200 (2 deposits in the last 30 days); `/broker/accounts/activities/operations` 200 (0 operations). No credentials printed.
- The new API differs from the old one in host, auth body (JSON) and envelope (`{ meta, data, error }`), so it needs its own client.
