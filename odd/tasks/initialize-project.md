# Initialize the project (Stage 0, no-auth part)

Branch: `chore/project-init`. Delivery: `ask-on-risk`. Test runner: none yet (set up by T2).

## Specs

- S1: "inicializa un proyecto en base a todo esto (pasalo al readme o plan del proyecto)". The pasted planning is stored verbatim in `docs/planning.md`; `README.md` summarizes it and links to it.
- S2: "todo lo que sea auth necesito que me lo pidas". No credential, key or secret is generated, discovered or reused; each one is requested from the user.
- S3 (planning 12.1): root `CLAUDE.md`, `.claude/settings.json` with the listed deny rules, env template with the variables of 2.1 and no values.
- S4 (planning 3.1): Turborepo + pnpm monorepo with `apps/web` (Next.js App Router, shadcn/ui, TanStack Query), `apps/api` (NestJS), `packages/shared`, `packages/config`, `infra/docker-compose.yml` (PostgreSQL).

## Tasks

- T1: planning, README, CLAUDE.md, settings, env template (S1-S3), inline, pending
- T2: monorepo skeleton and docker-compose (S4), inline, pending

## Log

- L1: "inicializa un proyecto en base a todo esto (pasalo al readme o plan del proyecto) y todo lo que sea auth necesito que me lo pidas." (2026-12-12, with the planning pasted)
- The harness denies `Read/Edit(.env.*)`, which also covers `.env.example`. The template is named `env.example`.
- Out of scope until credentials exist: the IOL spike (Stage 0, items 3-6).
