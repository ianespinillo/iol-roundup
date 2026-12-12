# CEDEAR-only buys, portfolio cleanup, purchase alert

Branch: `feat/mvp`. Delivery: `ask-on-risk`. Checks: `pnpm --filter api test`, `pnpm --filter api test:e2e`, `pnpm --filter web lint`, `pnpm --filter web build`.

## Specs

- S1: "el unico problema es que no acepta acciones en dolares, necesito que todas esten en cedear y sino que no se puedan comprar las acciones que no tienen cedear asi se puede comprar todo." The buyable universe is CEDEARs in pesos (plus the peso fund already used by the round-up). Instruments of type `ACCION` have no CEDEAR and are not offered, not savable in a new route/strategy, and not placeable from Operar. Operar no longer offers the United States, `ADRs`, or a USD filter.
- S2: "en el apartado \"Portafolio\" necesito que elimines la parte de \"Distribucion real vs ruta activa\" que se vea nomas la distribucion por instrumento que aparece arriba." Remove the route-comparison card and keep the instrument distribution card.
- S3: "haz que aparezca una alerta de compra cuando se hace una compra en el apartado \"Hacer compras\" asi se sabe que la compra se ejecuto." A visible toast announces an approved purchase (and a different one for a declined purchase); the receipt stays.

### Assumptions (not requested; change on request)

- A1: "acciones que no tienen cedear" means `instrumentType === 'ACCION'`; the peso fund (`FCI`) and any CEDEAR-ETF stay available to the round-up.
- A2: Operar is the only screen with country/currency options; it is restricted to Argentina, type `cedears`, currency `ARS`, and the API rejects any other order before touching IOL.
- A3: existing routes that already contain `ACCION` nodes are not rewritten; they can still be edited to remove them. New routes, chat proposals and merchant mappings cannot add `ACCION`.
- A4: the alert is a Sonner toast; it does not replace the receipt or the polled transaction trace.

## Tasks

- T1: filter `ACCION` from the instrument list/search and `requireKnown`; remove GGAL/YPFD merchant mappings and add a data migration — inline, done
- T2: Operar restricted to Argentine CEDEARs in ARS, plus a server-side order guard — inline, done
- T3: remove "Distribución real vs ruta activa" from Portafolio — inline, done
- T4: purchase toast in Hacer compras — inline, done
- T5: update unit/e2e tests and run the checks — inline, done

## Log

- L1 (2026-12-12): "el unico problema es que no acepta acciones en dolares, necesito que todas esten en cedear y sino que no se puedan comprar las acciones que no tienen cedear asi se puede comprar todo."
- L2 (2026-12-12): "en el apartado \"Portafolio\" necesito que elimines la parte de \"Distribucion real vs ruta activa\" que se vea nomas la distribucion por instrumento que aparece arriba."
- L3 (2026-12-12): "haz que aparezca una alerta de compra cuando se hace una compra en el apartado \"Hacer compras\" asi se sabe que la compra se ejecuto."
- The IOL client already filters list rows to peso instruments; the remaining dollar path is the newer account trading API used by Operar (countries AR/US and `ADRs`).
- Implementation: `IolQuoteProvider.list()`/`FixtureQuoteProvider.list()` hide `ACCION`; `MarketService.requireKnown` rejects `ACCION` for new routes/strategies/chat proposals. Operar uses `country=AR`, `type=cedears`, filters to `ARS`, removes the country/type/currency selectors and the market selector, and `ManualTradingService.place` fetches the asset and rejects anything that is not a CEDEAR in pesos (`ONLY_CEDEARS`) before touching IOL.
- Merchant seed no longer maps Banco Galicia (GGAL) or YPF (YPFD), which are Argentine stocks without a CEDEAR. Migration `0004_cedear_only.sql` deletes existing `ACCION` merchant mappings; it was applied to the dev database.
- Existing routes that already contain `ACCION` nodes are not rewritten (A3); the user can remove those nodes. New selections cannot add them.
- Portafolio: removed the `RouteComparison` card and its imports; the "Distribución por instrumento" card stays.
- Hacer compras: the purchase mutation now shows a Sonner toast (`Compra realizada en …` or `Compra rechazada en …`); the receipt remains.
- Checks: `pnpm --filter web lint` clean; `tsc --noEmit` clean; `pnpm --filter web build` clean; API unit 190 passed; API e2e 161 passed; migration applied.
- Risk: item 1 (data migration deleting merchant mappings) and item 3 (API/behavior: new CEDEAR-only validation). Independent verification required.

