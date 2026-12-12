# Rediseño estético y de usabilidad (Hallmark · Tilly)

Branch: `feat/mvp`. Delivery: `ask-on-risk`. Checks: `pnpm --filter web lint`, `pnpm --filter web build`, `node ~/.claude/skills/hallmark/scripts/sloplint.mjs`.

## Specs

- S1: "no te olvides de usar la skill Hallmark." The redesign follows Hallmark: the Floor, the Tilly material, the sweep. Stamp and critique lines live at the top of `globals.css`.
- S2: "los colores van a ser #f5dfca y #423323 como principales, define la paleta de colores que mas convenga." `#f5dfca` is the paper, `#423323` the ink; the rest of the palette (surfaces, rules, muted text, terracotta accent, olive positive, rust negative) is defined to fit them.
- S3: "el estilo que vamos a usar es Tilly." Hallmark's `modern-minimal` Tilly exemplar is the reference: warm paper, ink pills, hairline rules, General Sans display over Geist Mono figures, 8px cards, pill buttons, restrained, generous space, one idea per screen.
- S4: "agrega las imagenes de las tiendas en \"Hacer compras\", usa imagenes reales de las que existan, en las cuales no existan inventales un logo." Every store tile shows a brand mark. Real brands use real marks; the invented neighbourhood stores get designed local SVG logos. No invented number, quote or real-brand logo.
- S5: "Hay que rehacer el front a nivel estetico y de usabilidad." Every screen is re-skinned and re-composed for clarity: a persistent sidebar nav, a page header with one action, readable tables, larger money figures, clearer forms and states.

### Assumptions (not requested; change on request)

- A1: the route canvas keeps React Flow; only its chrome, nodes, panel and tables are restyled.
- A2: Operar stays hidden and untouched beyond inheriting the new tokens.
- A3: no API or schema change is needed; the store logo mapping is front-end only and `logoUrl` still wins when an admin sets it.
- A4: dark mode is out of scope; the app ships light only, so no `.dark` token block is kept.

## Tasks

- T1: design system: tokens, fonts, base CSS, shadcn primitives (button, card, badge, table, tabs, inputs, overlays) — inline, done
- T2: app shell (sidebar + mobile sheet), page header, feedback states, login and registro — inline, done
- T3: Hacer compras: store grid with real/invented logos, search, payment panel, receipt — inline, done
- T4: Inicio: chat panel, proposal, route editor, canvas, node properties — inline, done
- T5: Movimientos + traza, Portafolio, Tarjeta, Estrategia, Onboarding, Admin — inline, done
- T6: sweep: lint, build, sloplint, screenshots, fixes — inline, done (screenshots unavailable: no puppeteer/chrome)

## Log

- L1 (2026-12-12): "Hay que rehacer el front a nivel estetico y de usabilidad aca van las instrucciones: Primero, no te olvides de usar la skill Hallmark. Segundo, los colores van a ser #f5dfca y #423323 como principales, define la paleta de colores que mas convenga. Tercero, el estilo que vamos a usar es Tilly. Cuarto, agrega las imagenes de las tiendas en \"Hacer compras\", usa imagenes reales de las que existan, en las cuales no existan inventales un logo."
- Pre-flight: Tilly is Hallmark's `modern-minimal` exemplar (`scripts/fixtures/exemplars/modern-minimal.html`), not a theme slug. Project has no `design.md`; shadcn tokens at `apps/web/src/app/globals.css`, fonts Geist via `next/font` in `app/layout.tsx`. Web + API + Postgres are running locally.
- Scope: 11 private screens, admin, onboarding, login/registro. No web tests exist; checks are lint, build and Hallmark's sloplint.
- Design system: paper `#f5dfca`, ink `#423323`, surfaces `#f9ead9`/`#efd6bd`, rules `#ddc0a2`, muted `#6f5743`, terracotta accent `#b85a34`, olive `#4f6a3e`, ochre `#c99a3f`, rust `#a23c2a`. General Sans (local, 400/500/600 from Fontshare) as display and body; Geist Mono for figures. Radius 8px; buttons are ink pills.
- Shell: fixed sidebar with wordmark, seven sections, account; the mobile bar opens the same nav in a sheet. Pages share a display header with one action and a capped measure.
- Store marks: real brands use real SVGs (Simple Icons: McDonald's, Coca-Cola, Apple, Netflix, Starbucks, Nike; Wikimedia Commons: Mercado Libre, Amazon, Walmart, Disney+, YPF, Banco Galicia). The twelve neighbourhood stores have invented local line marks in `apps/web/public/merchants/`. Mapping in `apps/web/src/lib/merchant-logos.ts`; an admin `logoUrl` wins.
- Checks: `pnpm --filter web lint` clean; `pnpm exec tsc --noEmit` clean; `pnpm --filter web build` compiled (18 routes); `sloplint --genre modern-minimal --scope app` clean (0 FAIL, 0 REFLEX, 0 WARN across 60 files). `/login`, `/registro`, `/dashboard`, `/compras`, `/portafolio`, `/tarjeta`, `/estrategia` return 200 on the dev server; all 24 merchant SVGs return 200. Render tier not run: no puppeteer-core or Chrome available.
- Risk: item 6 (no web test suite would catch a presentational regression); independent verification required. No API, schema, money or execution code changed.
- Verification (independent `gentle-ai-verify`, commits `0aed31f..3a36ee2`, baseline `b0aae35`): S1-S5 PASS, no blockers. Build/lint/tsc/sloplint clean, routes 200, 24/24 merchant marks mapped and valid, `apps/api`/`packages/shared` diff empty. Advisories: the dashboard keeps its workbench header (A1/T4); no dark tokens (A4); no raster pass (no browser). Fixed after the handoff: declined receipts show an X, not a check. The proposed static test was not committed: `apps/web` has no test runner and adding vitest is a dependency change outside the requested scope.
- Commits: `0aed31f` design system and shell, `879ac8a` store marks, `3a36ee2` remaining screens. No push and no PR.


