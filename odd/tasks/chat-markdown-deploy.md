# Chat markdown + Docker/Render deploy

Branch: `feat/mvp`. Delivery: `ask-on-risk`. Checks: `pnpm --filter web lint`, `pnpm --filter web build`, `pnpm --filter api test`, `docker build`.

## Specs

- S1: "en el texto que devuelva el llm, parsealo para que por ej **hola** sea negrita, etc." Assistant messages render safe Markdown: bold, italic, strikethrough, inline and fenced code, links, headings, lists, blockquotes, tables and line breaks. Raw HTML is never rendered; links open in a new tab with `noopener noreferrer`.
- S2: "Segui las reglas y dockeriza todo como para subirlo a render". One deployable Docker image runs the web app, the API and a same-origin reverse proxy, plus a Render Postgres database through `render.yaml`; migrations and the merchant seed run on boot; `/health` is the health check; secrets come from Render, never from a committed file.
- S3: project rules hold in the image: no `.env` is copied or read, no real IOL order is sent by default (`ROUNDUP_EXECUTION=paper`, `EXECUTION_MODE=paper`), money stays `bigint`, and the API still owns every money movement.

### Assumptions (not requested; change on request)

- A1: one Render web service is simpler and avoids CORS/build-time API URLs; web + API share the container behind nginx. If memory on the free plan is tight, split into two Docker services later.
- A2: the browser calls the API through `/api` on the same origin, so `NEXT_PUBLIC_API_URL=/api` is inlined at build; server-side prefetch uses `API_INTERNAL_URL=http://127.0.0.1:3001`.
- A3: the Render free Postgres plan and free web plan are a demo target, not a production SLA.
- A4: IOL credentials and the LLM key are optional secrets set in the Render dashboard; without the LLM key the chat answers 503 as it does today.

## Tasks

- T1: Markdown renderer for assistant messages — inline, done
- T2: Docker image: multi-stage build, Next standalone, API `pnpm deploy`, nginx, start script — inline, done
- T3: `render.yaml`, `docker-compose.prod.yml`, `.dockerignore`, deploy docs — inline, done
- T4: local checks: lint, tsc, build, API tests, docker build/run — inline, done (docker build; the user confirmed the deploy works)

## Log

- L1 (2026-12-12): "en el texto que devuelva el llm, parsealo para que por ej **hola** sea negrita, etc. Segui las reglas y dockeriza todo como para subirlo a render"
- Markdown choice: `react-markdown` + `remark-gfm` + `remark-breaks`, no raw HTML, no `dangerouslySetInnerHTML`; links open in a new tab; only assistant messages are rendered as Markdown.
- Deploy shape: one Docker service (Next standalone + Nest + nginx on Render's `PORT`) + one Render Postgres. Build args from Render include `NEXT_PUBLIC_API_URL=/api`. Server-side prefetch uses `API_INTERNAL_URL=http://127.0.0.1:3001`; the browser uses same-origin `/api`.
- Image: `pnpm --filter web build` with `output: "standalone"`; `pnpm --filter api deploy --prod --legacy /app/api-runtime`; nginx proxies `/api` and `/health`; `start.sh` migrates, seeds and supervises the three processes.
- Checks: `pnpm --filter web lint` and `tsc --noEmit` clean; `pnpm --filter web build` clean; `docker build -t iol-roundup:test .` succeeded; the user confirmed "funciona todo".
- Risk: item 5 (new dependencies and Docker/deploy environment). A final independent verification is required.
- L2 (2026-12-12): "lo quiero en modo iol, ya necesito pushear a render". `render.yaml` now sets `EXECUTION_MODE=iol-sim`, `IOL_SEND_ORDERS=true`, `ROUNDUP_EXECUTION=iol-demo`; `IOL_USERNAME` and `IOL_PASSWORD` are `sync: false` prompts. Without them the API refuses to start. `IOL_API_BASE_URL` is the public IOL host. `docs/deploy.md` documents the real-money mode and the paper fallback. Pushed `feat/mvp` (the repo default branch) to GitHub, which is what Render builds.


