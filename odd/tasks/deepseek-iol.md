# DeepSeek, hidden balances, and the IOL demo round-up

Branch: `feat/mvp`. Delivery: `ask-on-risk`. Tests: Vitest (`pnpm test`, `pnpm --filter api test:e2e`).

## Specs

- S1: "implementa para deepsek" — add a DeepSeek provider for the chat, selectable with `LLM_PROVIDER=deepseek`.
- S2: "La tarjeta ponele saldo infinito, es una demo y no debe figurar dicho saldo." — the demo card is unlimited and its balance is not shown.
- S3: "el saldo de IOL tampoco debe de figurar en el front" — the available IOL balance is not shown; positions and movements stay.
- S4: "cuando se hace una compra con el saldo ficticio de la tarjeta entonces el saldo a redondear es verdaderamente dinero de la demo de IOL, ese dinero es el que se usa para hacer las inversiones." — the round-up investment is sent to the IOL demo account (new API, same account as Operar), behind the existing switches.

## Tasks

- T1: DeepSeek provider (OpenAI-compatible streaming, tools, replay) + config provider/model selection + tests — done
- T2: remove the card and IOL balance displays; card unlimited (backend already auto-funds) — done
- T3: new `IolDemoBroker` for the round-up on the new API, selected with `iol-sim`; idempotency key = order id; tests — done
- T4: docs + Engram mirror + checks — done (188 unit, 159 e2e, lint, build)

## Log

- DeepSeek: `apps/api/src/llm/deepseek.provider.ts`, selected in `llm.module.ts`; `LLM_PROVIDER=anthropic|deepseek`; default models `claude-opus-5-5` / `deepseek-flash` (DeepSeek-V4.1-Flash-1017).
- Hidden balances: removed the `CardBalance` and `IolAccountBalances` components and their usages (dashboard, tarjeta, compras, operar). The dashboard prefetch no longer loads them.
- Round-up real path: `apps/api/src/execution/iol-demo-broker.ts` uses `POST /broker/orders` and `GET /broker/accounts/activities/operations`; `ExecutionModule` picks it when `EXECUTION_MODE=iol-sim`. The order row id is the idempotency key; a login failure is `rejected`, a timeout/5xx is `unknown`, a refusal is `failed`.
- The card remains unlimited via `CARD_DEMO_UNLIMITED=true`; the front shows no card balance.
- Tests: 25 new/updated unit in the LLM/broker specs; full suites: 188 unit, 159 e2e; lint and build pass. No real IOL order or real LLM call was made.
- The running app is still `paper`; the round-up uses the IOL demo account only when `EXECUTION_MODE=iol-sim` and `IOL_SEND_ORDERS=true`.
