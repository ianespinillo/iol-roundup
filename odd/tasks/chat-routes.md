# Chat de Inicio: rutas con permiso y DeepSeek V4.1 Flash

Branch: `feat/mvp`. Delivery: `ask-on-risk`. Tests: Vitest (`pnpm test`, `pnpm --filter api test:e2e`).

## Specs

- S1: "El apartado 'operar' ocultalo, no lo vamos a usar para esta demo."
- S2: "en el apartado 'Inicio' queremos que una LLM hable con el usuario y pueda modificar o crear una nueva ruta [...] la IA siempre le tiene que pedir permiso para crear o modificar una ruta y no se puede salir de la asesoria de inversiones y creacion o modificacion de rutas."
- S3: if the user does not know, the AI asks which ETFs or stocks interest them and builds the route from that.
- S4: "El modelo que vamos a usar es Deepseek v4.1 flash."

## Tasks

- T1: hide Operar from the nav and the dashboard; keep the page/API — done
- T2: system prompt scoped to investments + routes; permission before any route tool; discovery questions; route save after permission — done
- T3: deterministic permission gate (latest user message must be an affirmative) — done
- T4: save the route from the chat (`propose_route` with `save:true`), `route_saved` stream event, canvas refresh — done
- T5: DeepSeek is the default provider (`deepseek-flash`) — done
- T6: tests + docs + Engram — in progress

## Log

- The chat tools `propose_route`/`update_route_node`/`set_route_residual` are blocked unless the latest user message is an explicit yes (sí, dale, ok, armala, creala, ...). The model gets a tool error telling it to ask permission.
- `propose_route` accepts `save:true`; it creates or updates the route for the user after validation and emits `route_saved`; the front invalidates routes and selects it in the canvas.
- The system prompt now rejects off-topic requests and asks about ETFs/stocks/sectors/risk when the user is unsure.
- DeepSeek default model `deepseek-flash` (DeepSeek-V4.1-Flash-1017); `LLM_PROVIDER` default is `deepseek` for this demo.
- Chat e2e: permission-blocked and permission-then-save tests added; route tests send an affirmative message.
