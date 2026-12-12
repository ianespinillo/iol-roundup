# Trading screen: buy and sell on IOL (ARS and USD)

Branch: `feat/mvp`. Delivery: `ask-on-risk`. Tests: Vitest (`pnpm test`, `pnpm --filter api test:e2e`).

## Specs

- S1: "no uses mas el gentle-ai reviewer. quiero que el tab simulador lo reemplazes por compra y venta de acciones bonos y mas que permita la cuenta en dolares y en pesos. por otro lado saca el saldo demo."
- S2: the Simulador tab is replaced by an **Operar** screen with buy and sell.
- S3: the screen lists and trades actions, CEDEARs, ETFs, bonds, ONs, options and US ADRs/tickers, with the ARS and USD accounts. The asset's own currency decides which balance pays.
- S4: the demo balance disappears from the UI: no demo wallet, no top-up, no onboarding "saldo" step, no simulator.
- S5: orders are sent only with `EXECUTION_MODE=iol-sim` **and** `IOL_SEND_ORDERS=true` **and** IOL credentials. Without that, the screen browses and estimates but the submit answers `409 TRADING_DISABLED`.
- S6: no automatic retry. A timeout or unreadable answer is reported as `unknown` and must be checked in IOL; a second order needs a new idempotency key chosen by the person.
- S7: credentials are never logged or returned. The new API is `https://api.iolinversiones.com` (`IOL_ACCOUNT_BASE_URL`).

## Tasks

- T1: shared contracts for trading (asset lists, quote, estimate, order, result, config) — done
- T2: API: client methods, trading service/controller, manual order service inside `execution`, unit and e2e tests — done (37 new unit / 5 new e2e)
- T3: web `/operar` screen, nav/dashboard links, remove demo balance and simulator — done
- T4: docs + Engram mirror + checks (no gentle-ai reviewer) — in progress

## Log

- L1 (2026-12-12): the user's request quoted in S1.
- API probe (read-only, no orders): AR types = acciones, cedears, etfs, opciones, bonos, letras, obligaciones_negociables, fondos, cauciones, cheques, indices, monedas. Working AR screeners: acciones (100), cedears (1075), etfs (3), opciones (1200), bonos (258), ONs (1061). US screeners: ADRs (191) works; acciones_usa/etfs fail 500. Direct quotes/assets work for AAPL and MSFT (NASDAQ, USD); GGAL (BCBA, ARS). Estimate works for GGAL (ARS) and AAPL (USD). Lot sizes: GGAL 1, AE38 100.
- Decision: AR lists come from the screener; US uses the ADR panel plus direct ticker lookup (asset + quote), because the US screener is partially unavailable. Orders go through the new API `POST /broker/orders` with `X-Idempotency-Key`, inside the `execution` module (CLAUDE.md rule 4).
- Live checks (no order sent): `/trading/config` answered `enabled: false`, reason `EXECUTION_MODE is paper`; types for AR returned the 12 classes; `bonos` returned 13 panels and 258 assets; GGAL asset/quote and the ARS estimate answered 200. The web build lists `/operar` and `/simulador` is gone (404).
- Tests: 171 API unit, 156 e2e, web build and lint pass. No `POST /trading/orders` was sent to the real API; the send path is covered with doubles only.
- Risk: items 2 (any session can operate the single omnibus account), 3 (new endpoints/contracts), 5 (real-money order path gated by two switches). The first real order remains unverified against IOL.
