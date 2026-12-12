# iol-roundup

Cada compra con una tarjeta simulada se redondea hacia arriba y la diferencia se invierte en IOL según la estrategia de la persona usuaria. Stack: Next.js, NestJS, PostgreSQL.

> Solo para la demo del hackatón. La cuenta ómnibus no es apta para producción (ver planning, sección 2). Las órdenes reales a IOL están apagadas por defecto y nunca se probaron contra IOL.

Estado, uso y riesgos: [`docs/status.md`](docs/status.md).

## Arranque

1. `cp env.example .env` y completar los valores.
2. `pnpm install`
3. `pnpm db:up`
4. `pnpm db:migrate && pnpm db:seed`
5. `pnpm dev` (web en `:3000`, api en `:3001`)

`JWT_SECRET` pide al menos 32 caracteres y `DATA_ENCRYPTION_KEY` 32 bytes en base64 o hex (`openssl rand -base64 32`). `DEMO_MODE=true` habilita el POS; la pantalla es **Hacer compras**. `CARD_DEMO_UNLIMITED=true` (por defecto) hace que la tarjeta demo se auto-fonde y que el redondeo salga de IOL. `EXECUTION_MODE` es `paper` por defecto; `iol-sim` envía órdenes reales y además necesita `IOL_SEND_ORDERS=true`. Para detener: `Ctrl+C` y `pnpm db:down`.

## Ejecución

Motor legado del redondeo: sigue en la API para tests, pero la pantalla principal de inversión es **Operar**.

- Cada compra cubierta queda `ALLOCATED`; la cola pg-boss (mismo PostgreSQL, esquema `pgboss`) la lleva a `SETTLED`. Con `EXECUTION_MODE=paper` no se manda ninguna orden: el fill se simula con la cotización.
- `EXECUTION_MODE=iol-sim` más `IOL_SEND_ORDERS=true` envía **órdenes reales con dinero real**, con tope por orden (`IOL_MAX_ORDER_CENTS`). Leer [`docs/status.md`](docs/status.md) antes.
- Activos y cotizaciones: fixture fijo (precios ficticios, incluye el FCI `IOLPESOS`). Con `IOL_API_BASE_URL`, `IOL_USERNAME` e `IOL_PASSWORD` cargadas, salen de IOL: listas de acciones, CEDEARs y FCI en pesos (`GET /market/instruments`).
- Precio límite = ask + 0,5 %. Comisión estimada 0,5 % (supuesto, sin confirmar). Los FCI se suscriben por monto, sin buffer ni comisión.
- `MARKET_HOURS=byma` encola las órdenes fuera de 11–17 de lunes a viernes; por defecto el mercado está siempre abierto.
- En `paper`, una orden fallida se reintenta 3 veces con backoff; después queda `FAILED` con el dinero en `RESERVED` hasta que un admin la reintente. En modo real, un envío con resultado desconocido nunca se repite solo.
- `POST /strategy/preview` supone que la compra se puede pagar.

## Hacer compras (tarjeta demo)

La pantalla **Hacer compras** simula compras con la tarjeta: cada tienda es un cuadrado seleccionable, la compra es en pesos y después se paga con un checkout de la propia tienda. El saldo de la tarjeta es dinero ficticio, infinito y no se muestra; se auto-fonda y nunca rechaza por saldo (`CARD_DEMO_UNLIMITED=true` por defecto). El redondeo de cada compra se fondea desde la cuenta IOL y se muestra como "Redondeo desde IOL". Con `ROUNDUP_EXECUTION=iol-demo` (por defecto) manda la orden a la cuenta demo cuando alcanza para un nominal; si no, queda acumulado. `ROUNDUP_EXECUTION=paper` simula el fill. Verificado con una compra real de MCD 2 (orden 25040) en la cuenta demo.

## Chat de Inicio (asesor de rutas)

El chat del dashboard usa el LLM configurado (**DeepSeek V4.1 Flash** por defecto) y solo ayuda con inversiones y con crear o modificar rutas. Antes de tocar una ruta **pide permiso y espera un sí**; si el usuario no sabe qué armar, pregunta por ETFs, acciones, CEDEARs, sectores o riesgo y arma la ruta con esas respuestas. Después del permiso puede guardarla (`save:true`); la ruta queda en el lienzo. No puede salir de ese alcance.

## Operar (oculta en esta demo)

La pantalla **Operar** está oculta para esta demo; el código y la API quedan para más adelante. Usa la API nueva (`api.iolinversiones.com`) para buscar acciones, CEDEARs, ETFs, opciones, bonos y ONs de Argentina, y ADRs o tickers de EE.UU., en cuentas ARS y USD.

Las órdenes de Operar solo salen con `EXECUTION_MODE=iol-sim` **e** `IOL_SEND_ORDERS=true` y credenciales de IOL; si falta algo, la API responde `409 TRADING_DISABLED`. El tope por orden es `IOL_MAX_ORDER_CENTS`. Nunca se reintenta una orden sola: un resultado desconocido se muestra para revisarlo en IOL. El estado se lee de las operaciones de IOL. La pantalla no muestra el saldo disponible.

## Cuenta IOL (real)

Las posiciones y los movimientos que se ven en la app salen de la **cuenta IOL real**, por la API nueva (`IOL_ACCOUNT_BASE_URL`, por defecto `https://api.iolinversiones.com`). **El saldo disponible no se muestra en el front**; se usa para las inversiones. Necesita `IOL_USERNAME` e `IOL_PASSWORD`; sin ellas la API responde `503 IOL_NOT_CONFIGURED` y no inventa un saldo.

El saldo de la tarjeta es ficticio, infinito y tampoco se muestra; la cuenta IOL es real y es la fuente del redondeo. En Portafolio se ve lo invertido y lo acumulado. Con `ROUNDUP_EXECUTION=iol-demo` (por defecto), el redondeo manda la orden a la misma cuenta demo de IOL que Operar.

## Chat (etapa 5)

- `LLM_PROVIDER` es `deepseek` (por defecto, modelo `deepseek-flash` = V4.1 Flash) o `anthropic` (`claude-opus-5-5`). `LLM_API_KEY` es la clave del proveedor; sin ella la API arranca igual y el chat responde 503 `LLM_NOT_CONFIGURED`. `LLM_MODEL` es opcional.
- MCP de IOL: apagado salvo que se cargue `IOL_MCP_TOKEN`; la API nunca inicia un flujo OAuth. Solo se ofrecen las tools listadas en `IOL_MCP_ALLOWED_TOOLS` (vacía por defecto; las no permitidas se escriben en el log al listar). Las de portafolio, saldo y órdenes se deniegan aunque estén listadas. Cada llamada queda en `mcp_tool_calls`.
- El chat no ordena ni guarda rutas: las propuestas son borradores.
- Endpoints: `POST /chat/sessions`, `GET /chat/sessions`, `GET|POST /chat/sessions/:id/messages`. El `POST` responde SSE; cada línea `data:` es un `chatStreamEventSchema`.

## Pruebas

| Comando | Qué corre | Necesita |
|---|---|---|
| `pnpm test` | Reglas puras | Nada |
| `pnpm --filter api test:e2e` | API por HTTP | PostgreSQL con la base `iol_roundup_test` (se borra en cada corrida) |

La base de pruebas no la crea docker-compose: hay que crearla una vez.

## Qué hace

| Bloque | Resumen |
|---|---|
| Dashboard | Chat con el LLM (asesor de inversiones y rutas) + lienzo con el árbol de rutas. |
| Hacer compras | Tiendas simuladas con la tarjeta demo; el redondeo se ejecuta en la cuenta demo de IOL o queda acumulado. |
| Operar | Oculta en esta demo; compra y venta real por la API nueva. |
| Portafolio | Invertido en IOL + redondeo acumulado (carry, earmarks, en órdenes). |
| Movimientos | Pestañas con las compras de la tarjeta y los movimientos de IOL. |
| Estrategia | Para Porcentaje al comercio / Solo rutas se elige y activa la ruta. |
| Tarjeta | Emisión propia simulada, vinculada al DNI; saldo ficticio auto-fondado. |
| Ejecución | API REST de IOL, sin LLM. Subledger por persona usuaria. |

## Estado

| Etapa | Contenido | Estado |
|---|---|---|
| 0 | Base del monorepo | Hecha |
| 0 | Spike contra IOL (`docs/iol-spike.md`) | Parcial: login, cotización y listas OK; ninguna orden enviada |
| 1 | Usuarios, tarjeta, billetera | Hecha (api) |
| 2 | Compras y redondeo | Hecha (api) |
| 3 | Estrategias, rutas, asignación | Hecha (api) |
| 4 | Ejecución y subledger | Hecha (`paper`; envío real a IOL sin probar contra IOL) |
| 5 | Chat con LLM y MCP | Hecha (api; sin probar contra el LLM ni el MCP reales) |
| 6 | Front funcional | Hecho (sin probar en navegador) |
| 7 | Endurecimiento para la demo | Pendiente |
| 8 | Estética | Pendiente |

## Puntos a resolver en el planning

| # | Punto | Estado |
|---|---|---|
| 1 | 5.1, tabla: en la fila de $1.400 el faltante es $400,00, no $399,60. | Implementado con $400,00 |
| 2 | 5.1: `CARRY_OVER` figura como `carry_in` y como fuente de cobertura. | `carry_in` es solo lo que sobra después de cubrir |
| 3 | 4.1: `dni_hash` como hash simple se rompe por fuerza bruta. | Implementado como HMAC con clave |
| 4 | 11: proveedor de LLM y ETF por defecto. | Pendiente (hoy `DEFAULT_SYMBOL` = `SPY`) |

Diferencias con la sección 4.1: `users.role`, `transactions.user_id` (la clave de idempotencia es única por usuario), `decline_reason` y `shortfall_cents`.

Especificación completa: [`docs/planning.md`](docs/planning.md).
