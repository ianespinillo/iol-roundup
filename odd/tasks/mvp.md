# Implement the MVP (planning stages 1-6)

Branch: `feat/mvp`. Delivery: `ask-on-risk` (chain strategy asked before any PR). Tests: Vitest (`pnpm test`).

## Specs

`docs/planning.md` is the specification; each S# points to its verbatim sections.

- S1: users, auth, cards, double-entry wallet (stage 1; 4.1, 5.5, 5.6, 6). DNI and PAN encrypted with AES-GCM.
- S2: merchants, transactions, rounding, coverage, idempotency, POS simulator (stage 2; 4.3, 5.1).
- S3: strategies, routes, allocation, `/strategy/preview` (stage 3; 4.2, 5.2).
- S4: execution in paper mode, pg-boss jobs, earmarks, portfolio, reconciliation, admin (stage 4; 3.3, 5.3, 5.4).
- S5: LLM provider interface, MCP client with read-only allowlist, local tools, SSE chat (stage 5; 3.5).
- S6: web screens with plain shadcn and TanStack Query (stage 6; 7).

Stages 7 and 8 (demo hardening, styling) come later.

### Assumptions (not requested; change on request)

- A1: coverage follows the 5.1 order; `carry_in` is only the `CARRY_OVER` left after coverage, so nothing counts twice. The $1.400 example is short $400,00.
- A2: money already assigned to pending intents is not free `INVESTABLE` for later coverage.
- A3: `dni_hash` is an HMAC with a key derived (HKDF) from `DATA_ENCRYPTION_KEY`.
- A4: ORM is Drizzle. LLM provider behind the interface: Anthropic (D10 still open).
- A5: no code path sends an order to IOL. `EXECUTION_MODE=iol-sim` fails at startup until the simulator is confirmed.
- A6: keys come only from the environment. Tests use obvious dummy values.

- S7: "A la horade buscar activos en el componente de saldo restante del mapa de rutas necesito que se carguen todos los activos y que la busqueda simplemente filtre (por nombre o ticker)."
- S8: "enganchalo a la api de iol, que funcione con iol".
- S9: "documenta todo y guardalo en engram".

## Tasks

- T1: shared schemas, DB, S1, S2 - delegated (context backstop), done, ce15cf5..f7483ed
- T2: S3, S4 - delegated (context backstop), done, 378753a..74d88af
- T3: S5 - delegated (parallel with T4), done, f66263b
- T4: S6 - delegated (parallel with T3), done, 40afe56
- T5: independent verification of S1-S6 - delegated, done

- T6: full IOL instrument catalog and client-side search (S7) - delegated (context backstop), done
- T7: IOL order execution behind an explicit switch, default off (S8) - delegated (context backstop), done
- T8: project documentation and Engram record (S9) - done, docs/status.md
- T9: real IOL account (balance, positions, movements) - tracked in `odd/tasks/iol-account.md` (S1-S5), done
- T10: Operar (buy/sell in ARS and USD) replacing the simulator, demo balance removed - tracked in `odd/tasks/trading.md` (S1-S7), done
- T11: Hacer compras (demo card, store grid, round-up funded by IOL) - tracked in `odd/tasks/card-purchases.md` (S1-S5), done
- T12: DeepSeek provider, hidden card/IOL balances, round-up sent to the IOL demo account - tracked in `odd/tasks/deepseek-iol.md` (S1-S4)
- T13: hide Operar; chat creates/modifies routes with permission and DeepSeek V4.1 Flash - tracked in `odd/tasks/chat-routes.md` (S1-S4)
- T14: execute the round-up in the IOL demo account; portfolio invested/accumulated; purchases in Movimientos; active route in Estrategia - tracked in `odd/tasks/execute-roundup.md` (S1-S4), done

## Log

- L1: "escucha, ponete a implementar todo el codigo sin trabarnos en esto. Despues nos enfocamos en esto, la bd levantala vos manualmente con estas crdenciales: POSTGRES_USER=ioluser POSTGRES_PASSWORD=iolpassword POSTGRES_DB=iol_roundup y dame el url a pegar" (2026-12-12). "esto" = the IOL simulator question.
- Postgres running (`infra-postgres-1`, 127.0.0.1:5432), with databases `iol_roundup` and `iol_roundup_test`.
- T1: mid-task `apps/api` went to the desktop Trash (13:25); it was restored and the writer finished. Parent re-ran e2e: 61 passed. Risk: items 2, 3, 4 (auth, contracts, locking); verification in T5.
- To confirm with the user: daily card limit $500.000; top-up also works with `DEMO_MODE` off.
- T2: parent re-ran e2e (118 passed) and applied migrations to the dev database. Paper assumptions: 0.5% commission, `MARKET_HOURS=always`, fictitious fund `IOLPESOS`, fixture prices. Risk: items 1, 3, 4, 5.
- T3 and T4 run in parallel: disjoint surfaces (api+shared vs web), dependencies preinstalled, parent owns git.
- T3, T4: parent ran build, shared 35 / api 89 unit, lint, 134 e2e; all pass. Web never run in a browser; no web tests. Real LLM and MCP never called.
- T5: S1-S5 pass (S4 paper only, S5 scripted LLM only). One blocker: admin MCP log missing; fixed with `GET /admin/mcp` and the tab, RED (404) then 135 e2e passed. Open advisories: small amounts never buy a unit; preview ignores insufficient balance; admin instrument mapping accepts unknown symbols, leaving money in `RESERVED`; no login rate limit; top-up works with `DEMO_MODE` off.
- Risk: items 2, 3 (MCP log endpoint is admin-only and additive).
- L2 (2026-12-12): "baja todo y enganchalo a la api de iol, que funcione con iol. [...] necesito que se carguen todos los activos y que la busqueda simplemente filtre (por nombre o ticker)." L3: "documenta todo y guardalo en engram".
- A5 changes with S8: an order path to IOL may exist, but stays off unless the user sets both `EXECUTION_MODE=iol-sim` and `IOL_SEND_ORDERS=true`. The account is real and no simulator is documented.
- Read-only probe: `/api/v2/Cotizaciones/{acciones|cedears}/argentina/Todos` (96 / 1065 titles, `moneda` "1" = pesos), `/api/v2/Titulos/FCI` (18 funds).
- L4 (2026-12-12): "traete lo ultimo de engram y necesito poder ver el saldo de mi cuenta demo de IOL, no quiero un saldo hardcodeado, ni historial ni transacciones hardcodeadas, necesito pasar ya a todo IOL". Scope answer: "Todo IOL". New API `api.iolinversiones.com`: balances, positions and activities. Tracked as T9 / `odd/tasks/iol-account.md`.
- L5 (2026-12-12): Operar replaces the simulator (buy/sell ARS and USD) and the demo balance is removed. T10 / `odd/tasks/trading.md`.
- L6 (2026-12-12): "FUe un error nuestro borrar el saldo de mentira [...] que es de la tarjeta [...] la tarjeta tiene dinero falso y con ese dinero hace las compras, el redondeo [...] lo vamos a sacar del dinero de IOL [...] un apartado de 'Hacer las compras' [...] cada tienda separada en un cuadrado [...] NO muestres un saldo del banco, haz que el usuario tiene todo el que necesite." T11 / `odd/tasks/card-purchases.md`. The demo card is back, the round-up is funded by IOL, and the purchases screen has a store grid.
- T6-T8 done (5be0a3f..966da37). Parent: build, 134 unit, 149 e2e, lint pass; migration applied; real catalog listed read-only: 504 peso assets (418 CEDEAR, 71 ACCION, 15 FCI). Unconfirmed: order-number field of the buy response. Risk: items 1, 2, 3, 4.
- L4: "ignora eso, me lo confirmaron de iol" (simulator). App started with order sending enabled at the user's request.
