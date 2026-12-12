# Initialize the project (Stage 0, no-auth part)

Branch: `chore/project-init`. Delivery: `ask-on-risk`. Test runner: none yet (set up by T2).

## Specs

- S1: "inicializa un proyecto en base a todo esto (pasalo al readme o plan del proyecto)". The pasted planning is stored verbatim in `docs/planning.md`; `README.md` summarizes it and links to it.
- S2: "todo lo que sea auth necesito que me lo pidas". No credential, key or secret is generated, discovered or reused; each one is requested from the user.
- S3 (planning 12.1): root `CLAUDE.md`, `.claude/settings.json` with the listed deny rules, env template with the variables of 2.1 and no values.
- S4 (planning 3.1): Turborepo + pnpm monorepo with `apps/web` (Next.js App Router, shadcn/ui, TanStack Query), `apps/api` (NestJS), `packages/shared`, `packages/config`, `infra/docker-compose.yml` (PostgreSQL).

## Tasks

- T1: planning, README, CLAUDE.md, settings, env template (S1-S3), inline, done, bd941b2
- T2: monorepo skeleton and docker-compose (S4), inline, done, 0a7befa

## Log

- L1: "inicializa un proyecto en base a todo esto (pasalo al readme o plan del proyecto) y todo lo que sea auth necesito que me lo pidas." (2026-12-12, with the planning pasted)
- The harness denies `Read/Edit(.env.*)`, which also covers `.env.example`. The template is named `env.example`.
- Out of scope until credentials exist: the IOL spike (Stage 0, items 3-6).
- Evidence: build, test, lint, e2e and compose config passed. No RED test: scaffold only. `gentle-ai` is not installed, so no native assessment or review.
- NestJS Observe (external telemetry in the Nest template) removed; ESLint pinned to 9 for Next plugin peers.
- Verification (clean clone): S1, S2, S4 pass. Fixed: `apps/api/README.md` still advertised NestJS Observe. S3: `env.example` keeps three non-secret defaults (`POSTGRES_DB`, `IOL_MCP_URL`, `EXECUTION_MODE=paper`, the safe mode).
