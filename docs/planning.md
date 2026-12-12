# Planning MVP — App de inversión con IOL (Hackatón)

> Versión 2 · 2026-12-12 — incorpora: simulador de IOL, regla de saldo insuficiente, saldo residual por ruta, desarrollo con Claude Code.
> Alcance: funcionalidad primero. La estética va en la última etapa.
> Stack: Next.js (App Router) · NestJS · PostgreSQL · shadcn/ui · TanStack Query.

---

## 0. Resumen del producto

La app tiene tres bloques funcionales.

1. **Dashboard dividido.** A la izquierda, un chatbot que usa el MCP de IOL para planificar inversiones. A la derecha, un lienzo con un árbol de rutas de inversión.
2. **Tarjeta propia vinculada al DNI.** Cada compra con la tarjeta genera un redondeo. Ese dinero se invierte según la estrategia del usuario.
3. **Motor de ejecución.** Resuelve el destino de cada compra, manda la orden a IOL por API y registra la posición del usuario en un subledger.

Regla del hackatón: usar el MCP y la API de IOL. El diseño usa los dos:

| Componente | Usa | Motivo |
|---|---|---|
| Chatbot (análisis, planificación, generación de rutas) | **MCP de IOL** | Datos de mercado y análisis en lenguaje natural. |
| Motor de ejecución (órdenes por compra) | **API REST de IOL** | Ejecución determinística, sin pasar por un LLM. |

---

## 1. Decisiones tomadas

| # | Tema | Decisión |
|---|---|---|
| D1 | Redondeo | Se redondea **el gasto** hacia arriba. La diferencia va a la bolsa de inversión. |
| D2 | Niveles de redondeo | Configurables: al peso, a la decena, a la centena, al mil. |
| D3 | Monto extra | El usuario puede sumar un **monto fijo por compra** en su estrategia. |
| D4 | Tarjeta | **Simulada.** Emisión propia en el back. Compras disparadas desde un simulador de POS. |
| D5 | Vínculo | Un DNI = un usuario. La tarjeta pertenece al usuario. |
| D6 | Cuenta IOL | **Cuenta ómnibus** del equipo. El back lleva el subledger por usuario. |
| D7 | Destino del dinero | Lo define la estrategia. **Por defecto:** si el comercio cotiza, va a su acción; si no, va a la ruta activa; si no hay ruta, al ETF por defecto. |
| D8 | Ejecución | **Una orden por compra.** Cada **ruta** define qué hacer con el saldo que no alcanza para un nominal entero (ver D12). |
| D9 | Árbol de rutas | Lo genera el chat, el usuario lo edita a mano y puede guardar **varias rutas** con una activa. |
| D10 | LLM | Proveedor **a definir**. El back usa una interfaz abstracta de proveedor + cliente MCP. |
| D11 | Saldo insuficiente | La compra se aprueba si `SPENDABLE` cubre el gasto. Si no alcanza para el redondeo + monto fijo, se intenta cubrir con el resto de los saldos de la cuenta. Si no alcanza, **se cancela la operación de inversión** y el dinero queda guardado en la cuenta (ver 5.1). |
| D12 | Saldo residual | Se define **por ruta**. Dos opciones: **destino concreto** (un símbolo elegido) o **próxima transacción** (el saldo se suma a la próxima compra de la cuenta). |
| D13 | Entorno IOL | **Simulador provisto por IOL** con cuentas reales. No se opera con dinero real. |
| D14 | Desarrollo | Todo se construye con **Claude Code** y APIs de proveedores. No hay reparto de etapas entre personas (ver sección 12). |

---

## 2. Supuestos y pendientes

Estos puntos no están confirmados. Validalos en la Etapa 0.

| # | Supuesto | Cómo validarlo |
|---|---|---|
| S1 | La API de IOL autentica con `POST /token` (grant `password`) y devuelve `access_token` + `refresh_token`. | Spike de autenticación. **No pude leer la doc** (`api.iolinversiones.com` es una SPA). |
| S2 | La API tiene endpoints de cotización, compra, estado de orden, portafolio y estado de cuenta. | Spike de endpoints. |
| S3 | La orden de compra se manda por **cantidad entera** de nominales. | Probar una orden de 1 nominal. Revisar si existe orden por monto. |
| S4 | La API permite suscribir FCI **por monto**. | Revisar endpoint de FCI. Si existe, resuelve el problema de fracciones. |
| S5 | ~~No hay sandbox de IOL.~~ **Resuelto:** IOL provee un simulador con cuentas reales. | Confirmar URL base y horario del simulador (ver 2.1). |
| S6 | El MCP de IOL autentica por OAuth y tiene modos: Automático, Confirmar operaciones, Solo lectura. | Conectar el MCP y listar sus tools. |
| S7 | La tarjeta se financia con una **billetera prepaga simulada** del usuario. | Confirmar con el equipo. |
| S8 | ETF por defecto: un CEDEAR de índice amplio (ej. SPY). | Verificar ticker y mercado en IOL. |
| S9 | Horario de mercado BYMA: aprox. 11:00 a 17:00, días hábiles. | Verificar. Afecta la cola de órdenes. |

> **ADVERTENCIA — Regulación.** Custodiar fondos de terceros en una cuenta ómnibus requiere registro como ALyC o figura equivalente ante la CNV. Usá este esquema **solo para la demo del hackatón**. No lo lleves a producción sin asesoramiento legal.

> **ADVERTENCIA — Datos personales.** El DNI es un dato personal (Ley 25.326). Cifralo en reposo. Mostralo enmascarado en la UI.

> **PRECAUCIÓN — Fracciones.** Un CEDEAR puede costar decenas de miles de pesos. Con redondeo al peso, una compra aporta menos de $1. Casi ninguna compra alcanza para un nominal. Para la demo, usá redondeo a la centena o al mil, o un monto fijo, o un destino concreto de saldo que sea un FCI.

> **PRECAUCIÓN — Comisiones.** Una orden por compra con montos chicos puede costar más en comisiones que lo invertido. Verificá la comisión mínima de IOL. Mostrá el costo estimado en la UI.

### 2.1 Qué se necesita de la cuenta IOL

Usá **una cuenta dedicada** como cuenta ómnibus. No uses la cuenta personal de un integrante.

| # | Requisito | Para qué | Estado |
|---|---|---|---|
| C1 | Usuario y contraseña de la cuenta | La API emite el token con usuario y contraseña (S1). | Necesario |
| C2 | Acceso a la API habilitado en la cuenta | Sin esto, `/token` rechaza el login. Revisar en la configuración de la cuenta IOL si hay que activarlo o aceptar términos. | A verificar |
| C3 | 2FA: confirmar cómo afecta al login por API | Si la cuenta tiene 2FA, el login por contraseña puede fallar. Pedir a IOL el procedimiento para el simulador. | A verificar |
| C4 | Perfil de inversor completo | IOL puede bloquear la compra de CEDEARs o acciones si el test de perfil no está hecho o el perfil es conservador. Usá perfil moderado o agresivo. | Necesario |
| C5 | Saldo en pesos en el simulador | Todas las órdenes del MVP son en pesos. Cargá un saldo que cubra la demo (ej. $5.000.000). | Necesario |
| C6 | Número de cuenta comitente | Referencia para la reconciliación y los logs. | Necesario |
| C7 | Login del MCP con la misma cuenta | El MCP autentica por OAuth contra IOL. Elegí el modo **Solo lectura**. | Necesario |
| C8 | URL base del simulador | Confirmar si el simulador usa la misma URL de la API o una distinta, y si el token es distinto. | Preguntar a IOL |
| C9 | Horario del simulador | Confirmar si replica el horario de BYMA o opera 24 h. Define si hace falta la cola de mercado cerrado en la demo. | Preguntar a IOL |
| C10 | Límite de requests (rate limit) | Define el caché de cotizaciones y el backoff. | Preguntar a IOL |
| C11 | Instrumentos disponibles en el simulador | Confirmar que estén los CEDEARs del catálogo de comercios, el ETF por defecto y al menos un FCI. | A verificar en Etapa 0 |

Variables de entorno resultantes:

```
IOL_API_BASE_URL=        # C8
IOL_USERNAME=            # C1
IOL_PASSWORD=            # C1
IOL_ACCOUNT_NUMBER=      # C6
IOL_MCP_URL=https://mcp.invertironline.com
EXECUTION_MODE=iol-sim   # iol-sim | paper
DEFAULT_SYMBOL=          # S8
LLM_PROVIDER=            # D10
LLM_API_KEY=
DATA_ENCRYPTION_KEY=     # AES-GCM para DNI y PAN
```

> **ADVERTENCIA — Credenciales.** No subas el `.env` al repositorio. Bloqueá la lectura de `.env*` para Claude Code (ver sección 12). Compartí las credenciales por un canal privado.

---

## 3. Arquitectura

### 3.1 Repositorio

Usá un monorepo con Turborepo y pnpm.

```
/apps
  /web        → Next.js (App Router), shadcn/ui, TanStack Query
  /api        → NestJS
/packages
  /shared     → schemas zod, tipos, enums, cálculo de redondeo
  /config     → eslint, tsconfig, prettier
/infra
  docker-compose.yml → postgres (+ redis opcional)
```

Poné la lógica de redondeo en `/packages/shared`. Así el front muestra la vista previa con el mismo cálculo que el back.

### 3.2 Componentes del back (NestJS)

| Módulo | Responsabilidad |
|---|---|
| `auth` | Registro, login, JWT, sesión. |
| `users` | Alta con DNI, validación, perfil. |
| `cards` | Emisión, estado (activa, congelada), límites. |
| `wallet` | Billetera prepaga, carga de saldo simulada, ledger. |
| `merchants` | Catálogo de comercios y mapeo comercio → instrumento. |
| `transactions` | Recepción de compras, idempotencia, máquina de estados. |
| `rounding` | Cálculo de redondeo y monto fijo. |
| `strategies` | Configuración de estrategia por usuario. |
| `routes` | CRUD de rutas (grafo), validación de porcentajes, ruta activa. |
| `allocation` | Resolución del destino de cada compra. |
| `execution` | Órdenes a IOL, cola, reintentos, estados. |
| `iol` | Cliente REST de IOL: token, refresh, cotizaciones, órdenes. |
| `portfolio` | Subledger de posiciones por usuario y valuación. |
| `reconciliation` | Cruce entre posición ómnibus en IOL y suma de subledgers. |
| `chat` | Sesiones, mensajes, streaming, orquestación del LLM. |
| `llm` | Interfaz `LlmProvider` con implementaciones por proveedor. |
| `mcp` | Cliente MCP hacia IOL, allowlist de tools, auditoría. |
| `simulator` | Endpoint de POS simulado (solo entorno demo). |

### 3.3 Cola de trabajos

Usá **pg-boss** (cola sobre Postgres). No agrega Redis al stack.
Alternativa: BullMQ + Redis si el equipo ya lo conoce.

Trabajos:

- `transaction.process` → redondeo, asignación, creación de intención de inversión.
- `order.place` → envío de la orden a IOL.
- `order.poll` → consulta de estado hasta estado final.
- `order.market-open` → libera órdenes encoladas fuera de horario.
- `reconciliation.daily` → cruce ómnibus vs subledger.

### 3.4 Flujo principal (compra → inversión)

```
POS simulado
  → POST /simulator/purchase (idempotency-key)
  → transactions: AUTHORIZED
  → rounding: calcula redondeo + monto fijo
  → wallet: debita gasto + redondeo + monto fijo
  → transactions: ROUNDED
  → allocation: resuelve destino(s) según estrategia
  → investment_intents creadas
  → transactions: ALLOCATED
  → execution: calcula nominales enteros por intent
       ├─ qty ≥ 1 → order.place → IOL API
       └─ qty = 0 → aplica política de saldo
  → order.poll → FILLED / PARTIAL / REJECTED
  → portfolio: acredita nominales al subledger del usuario
  → wallet: ajusta diferencia entre precio estimado y precio real
```

### 3.5 Chat + MCP

```
Front (chat) → POST /chat/sessions/:id/messages (SSE stream)
  → chat service → LlmProvider (proveedor a definir)
       ├─ tools remotas: MCP de IOL (solo allowlist)
       └─ tools locales del back:
            · get_user_portfolio   (lee el subledger, no la cuenta ómnibus)
            · get_user_strategy
            · propose_route        (devuelve JSON de grafo validado)
            · update_route_node
  → el front recibe eventos: texto, tool_call, route_proposal
  → route_proposal se dibuja en el lienzo como borrador
```

> **ADVERTENCIA — Exposición de la cuenta ómnibus.** El MCP de IOL se conecta con la cuenta del equipo. Si el chat accede a tools de portafolio o saldo, **cualquier usuario ve la cuenta de todos**. Aplicá una allowlist: habilitá solo tools de cotizaciones y análisis de mercado. Bloqueá tools de portafolio, saldo y órdenes. El portafolio del usuario sale de la tool local `get_user_portfolio`.

> **PRECAUCIÓN — Modo del MCP.** Conectá el MCP en modo **Solo lectura**. Las órdenes salen solo desde el motor de ejecución por API REST.

Interfaz del proveedor:

```ts
interface LlmProvider {
  streamChat(input: {
    system: string;
    messages: ChatMessage[];
    tools: ToolDefinition[];      // locales
    mcpServers: McpServerRef[];   // remotos (si el proveedor lo soporta)
  }): AsyncIterable<LlmEvent>;
}
```

Si el proveedor elegido no soporta MCP remoto nativo, el back hace de cliente MCP con `@modelcontextprotocol/sdk`. El back lista las tools del MCP, las pasa al LLM como tools locales y ejecuta las llamadas.

---

## 4. Modelo de datos (PostgreSQL)

ORM sugerido: Prisma o Drizzle. Guardá montos en **centavos como `BIGINT`**. No uses `float` para dinero.

### 4.1 Tablas

**users**
| Columna | Tipo | Nota |
|---|---|---|
| id | uuid PK | |
| dni_hash | text UNIQUE | Hash para búsqueda y unicidad. |
| dni_encrypted | bytea | AES-GCM. |
| first_name, last_name | text | |
| birth_date | date | |
| email | text UNIQUE | |
| password_hash | text | argon2. |
| status | enum | `PENDING`, `ACTIVE`, `BLOCKED`. |
| created_at | timestamptz | |

**cards**
| Columna | Tipo | Nota |
|---|---|---|
| id | uuid PK | |
| user_id | uuid FK | |
| token | text UNIQUE | Identificador que usa el POS. No es el PAN. |
| pan_encrypted | bytea | Se muestra completo una sola vez. |
| last4 | char(4) | |
| bin | char(6) | BIN de prueba propio, fuera de rangos reales. |
| expiry_month, expiry_year | int | |
| cvv_hash | text | |
| status | enum | `ACTIVE`, `FROZEN`, `CANCELLED`. |
| daily_limit_cents | bigint | |

**wallet_accounts** — una fila por usuario y tipo
| Columna | Tipo | Nota |
|---|---|---|
| id | uuid PK | |
| user_id | uuid FK | |
| type | enum | `SPENDABLE` (saldo de la tarjeta), `INVESTABLE` (bolsa de inversión libre), `RESERVED` (órdenes en curso), `CARRY_OVER` (saldo para la próxima transacción), `EARMARKED` (saldo reservado para un símbolo concreto). |

**ledger_entries** — doble partida, inmutable
| Columna | Tipo | Nota |
|---|---|---|
| id | uuid PK | |
| journal_id | uuid | Agrupa los movimientos de una operación. |
| account_id | uuid FK | |
| amount_cents | bigint | Positivo = crédito, negativo = débito. |
| ref_type, ref_id | text, uuid | Compra, orden, carga, ajuste. |
| created_at | timestamptz | |

Regla: la suma de `amount_cents` de cada `journal_id` es cero. El saldo de una cuenta es la suma de sus entradas.

**merchants**
| Columna | Tipo | Nota |
|---|---|---|
| id | uuid PK | |
| name | text | |
| mcc | char(4) | Rubro. |
| logo_url | text | |

**merchant_instruments**
| Columna | Tipo | Nota |
|---|---|---|
| merchant_id | uuid FK | |
| symbol | text | Ej. `MCD`, `KO`, `MELI`, `GGAL`. |
| market | text | Ej. `bCBA`. |
| instrument_type | enum | `CEDEAR`, `ACCION`, `ETF`, `FCI`. |

**strategies** — una activa por usuario
| Columna | Tipo | Nota |
|---|---|---|
| id | uuid PK | |
| user_id | uuid FK | |
| rounding_level | enum | `NONE`, `PESO`, `DECENA`, `CENTENA`, `MIL`. |
| fixed_amount_cents | bigint | Monto fijo extra por compra. 0 = desactivado. |
| destination_mode | enum | `MERCHANT_FIRST` (default), `ROUTE_ONLY`, `MERCHANT_PERCENT`. |
| merchant_percent | int | Solo para `MERCHANT_PERCENT`. 0–100. |
| fallback_residual | jsonb | Política de saldo cuando no hay ruta activa. Default: `{ "mode": "NEXT_TRANSACTION" }`. |
| default_symbol | text | ETF por defecto. |
| active_route_id | uuid FK null | |

**routes**
| Columna | Tipo | Nota |
|---|---|---|
| id | uuid PK | |
| user_id | uuid FK | |
| name | text | |
| source | enum | `CHAT`, `MANUAL`. |
| status | enum | `DRAFT`, `SAVED`. |
| graph | jsonb | Nodos y aristas (ver 4.2). |
| residual | jsonb | Política de saldo de la ruta (ver 4.2 y 5.4). |
| canvas_state | jsonb | Posiciones y zoom. Separado de la lógica. |
| version | int | Control optimista de concurrencia. |

**transactions**
| Columna | Tipo | Nota |
|---|---|---|
| id | uuid PK | |
| card_id | uuid FK | |
| merchant_id | uuid FK | |
| idempotency_key | text UNIQUE | |
| amount_cents | bigint | Gasto original. |
| rounded_cents | bigint | Gasto redondeado. |
| roundup_cents | bigint | Diferencia. |
| fixed_cents | bigint | Monto fijo aplicado. |
| investable_cents | bigint | Total que entra a la bolsa en esta compra. |
| carry_in_cents | bigint | Saldo `CARRY_OVER` sumado desde transacciones anteriores. |
| funding_breakdown | jsonb | De qué cuentas salió el monto a invertir (ver 5.1). |
| strategy_snapshot | jsonb | Copia de la estrategia y de la ruta activa al momento de la compra. |
| status | enum | Ver 4.3. |
| created_at | timestamptz | |

**investment_intents** — una compra puede generar varias (por porcentajes)
| Columna | Tipo | Nota |
|---|---|---|
| id | uuid PK | |
| transaction_id | uuid FK | |
| user_id | uuid FK | |
| symbol, market | text | |
| amount_cents | bigint | |
| reason | enum | `MERCHANT`, `ROUTE_NODE`, `DEFAULT_ETF`, `EARMARK`. |
| route_node_id | text null | |
| status | enum | `PENDING`, `ORDERED`, `RESIDUAL`, `DONE`, `FAILED`. |

**earmarks** — saldo reservado para un símbolo (política `TARGET`)
| Columna | Tipo | Nota |
|---|---|---|
| id | uuid PK | |
| user_id | uuid FK | |
| symbol, market | text | Único por usuario + símbolo. |
| amount_cents | bigint | Se espeja en la cuenta `EARMARKED` del ledger. |
| source_route_id | uuid FK | Ruta que generó la reserva. |
| updated_at | timestamptz | |

**orders**
| Columna | Tipo | Nota |
|---|---|---|
| id | uuid PK | |
| intent_id | uuid FK | |
| iol_order_number | bigint null | |
| symbol, market | text | |
| quantity | int | Nominales enteros. |
| limit_price_cents | bigint | |
| filled_quantity | int | |
| avg_price_cents | bigint | |
| fees_cents | bigint | |
| status | enum | `QUEUED_MARKET_CLOSED`, `SENT`, `PARTIAL`, `FILLED`, `REJECTED`, `CANCELLED`. |
| raw_response | jsonb | Respuesta de IOL para auditoría. |

**positions** — subledger
| Columna | Tipo | Nota |
|---|---|---|
| user_id | uuid FK | |
| symbol, market | text | PK compuesta con user_id. |
| quantity | int | |
| cost_basis_cents | bigint | |

**chat_sessions**, **chat_messages**, **mcp_tool_calls** (auditoría: tool, input, output, duración, error).

**iol_credentials** — una fila (cuenta ómnibus): token cifrado, refresh, vencimiento.

### 4.2 Esquema del grafo de ruta (`routes.graph`)

```json
{
  "nodes": [
    { "id": "root", "type": "root", "label": "Bolsa de inversión" },
    { "id": "n1", "type": "bucket", "label": "Tecnología", "percent": 60 },
    { "id": "n2", "type": "instrument", "symbol": "AAPL", "market": "bCBA", "percent": 50 },
    { "id": "n3", "type": "instrument", "symbol": "MELI", "market": "bCBA", "percent": 50 },
    { "id": "n4", "type": "instrument", "symbol": "SPY", "market": "bCBA", "percent": 40 }
  ],
  "edges": [
    { "from": "root", "to": "n1" },
    { "from": "n1", "to": "n2" },
    { "from": "n1", "to": "n3" },
    { "from": "root", "to": "n4" }
  ]
}
```

Política de saldo de la ruta (`routes.residual`):

```json
// Opción A — próxima transacción
{ "mode": "NEXT_TRANSACTION" }

// Opción B — destino concreto
{ "mode": "TARGET", "symbol": "SPY", "market": "bCBA" }
```

Opcional: una hoja puede sobreescribir la política de la ruta con su propio campo `residual`. Si no lo tiene, hereda la de la ruta.

Reglas de validación (zod en `/packages/shared`):

1. Existe un solo nodo `root`.
2. El grafo es un árbol: sin ciclos y cada nodo tiene un solo padre.
3. Los hijos de cada nodo suman 100 %.
4. Las hojas son de tipo `instrument`.
5. Cada `symbol` existe en IOL (validación en el back contra cotización).
6. `residual` es obligatorio. Si `mode = TARGET`, el `symbol` también existe en IOL.

Peso efectivo de una hoja = producto de los porcentajes del camino. En el ejemplo: AAPL = 60 % × 50 % = 30 %.

### 4.3 Máquina de estados de la transacción

```
AUTHORIZED → ROUNDED → ALLOCATED → EXECUTING → SETTLED
     │           │          │           └──→ PARTIALLY_SETTLED
     │           │          └──→ FAILED (error no recuperable; requiere revisión)
     │           └──→ INVESTMENT_CANCELLED (compra aprobada, inversión cancelada por saldo)
     └→ DECLINED (sin saldo para el gasto, tarjeta congelada, límite)
```

---

## 5. Reglas de negocio

### 5.1 Redondeo

Trabajá en centavos enteros.

| Nivel | Unidad (centavos) |
|---|---|
| `PESO` | 100 |
| `DECENA` | 1.000 |
| `CENTENA` | 10.000 |
| `MIL` | 100.000 |

```ts
function roundUp(amountCents: bigint, unitCents: bigint) {
  const rounded = ((amountCents + unitCents - 1n) / unitCents) * unitCents;
  return { rounded, roundup: rounded - amountCents };
}
```

Ejemplo con una compra de $1.350,40:

| Nivel | Gasto redondeado | Redondeo |
|---|---|---|
| PESO | $1.351,00 | $0,60 |
| DECENA | $1.360,00 | $9,60 |
| CENTENA | $1.400,00 | $49,60 |
| MIL | $2.000,00 | $649,60 |

Reglas:

1. Si el gasto ya es múltiplo de la unidad, el redondeo es 0.
2. `required = roundup + fixed_amount`.
3. `investable = required + carry_in` (saldo `CARRY_OVER` de transacciones anteriores).
4. Débito del gasto: `amount` sale de `SPENDABLE`.

**Cobertura del monto a invertir (saldo insuficiente):**

1. Si `SPENDABLE < amount` → la compra se rechaza (`DECLINED`). No se mueve dinero.
2. Debitá `amount` de `SPENDABLE`. La compra queda aprobada.
3. Cubrí `required` en este orden, hasta completarlo:
   1. Saldo restante de `SPENDABLE`.
   2. Saldo de `CARRY_OVER`.
   3. Saldo libre de `INVESTABLE`.
4. Si la suma de las tres fuentes cubre `required` → debitá cada fuente y guardá el detalle en `funding_breakdown`.
5. Si no la cubre → **cancelá la operación de inversión**:
   1. No debites ninguna de las tres fuentes para la inversión.
   2. El dinero queda guardado en la cuenta, en sus saldos actuales.
   3. Marcá la transacción como `INVESTMENT_CANCELLED` con el faltante.
   4. El `CARRY_OVER` existente no se consume. Queda para la próxima transacción.

Ejemplo: gasto $1.350,40, redondeo a la centena ($49,60), fijo $500. `required = $549,60`.

| SPENDABLE | CARRY_OVER | INVESTABLE libre | Resultado |
|---|---|---|---|
| $5.000 | $0 | $0 | Aprobada. Inversión cubierta con `SPENDABLE`. |
| $1.500 | $300 | $200 | Aprobada. Cubre $149,60 + $300 + $100. |
| $1.400 | $100 | $0 | Aprobada. Inversión cancelada (faltan $399,60). Saldos quedan como están. |
| $1.000 | — | — | Rechazada. |

> **PRECAUCIÓN.** Usá una transacción de base de datos (`SERIALIZABLE` o bloqueo por usuario) para el débito y la cobertura. Dos compras simultáneas del mismo usuario no pueden leer el mismo saldo.

### 5.2 Resolución del destino

Entrada: compra, comercio, estrategia, ruta activa.

**`MERCHANT_FIRST` (default)**
1. Si el comercio tiene instrumento en `merchant_instruments` → 100 % al instrumento del comercio.
2. Si no, y hay ruta activa → reparto según pesos efectivos de las hojas.
3. Si no hay ruta → 100 % al `default_symbol`.

**`ROUTE_ONLY`**
1. Si hay ruta activa → reparto según la ruta.
2. Si no → 100 % al `default_symbol`.

**`MERCHANT_PERCENT`**
1. `merchant_percent` % al instrumento del comercio (si cotiza).
2. El resto según la ruta activa (o `default_symbol`).
3. Si el comercio no cotiza → 100 % según la ruta.

Redondeo de centavos en el reparto: asigná el resto de la división a la hoja con mayor peso. La suma de intents debe ser igual a `investable`.

### 5.3 Ejecución por compra

Para cada intent:

1. Si existe un `earmark` del usuario para el mismo símbolo, sumalo al intent.
2. Pedí la cotización a IOL (cacheá 15–30 s).
3. Calculá `precio_límite = ask × (1 + buffer)`. Buffer sugerido: 0,5 %.
4. Calculá `qty = floor(monto / (precio_límite + comisión_estimada_unitaria))`.
5. Si `qty ≥ 1` → reservá el monto en `RESERVED` y mandá la orden.
6. Calculá el residuo: `residuo = monto − qty × precio_límite − comisión`. Si `qty = 0`, el residuo es el monto completo.
7. Aplicá la política de saldo al residuo (5.4).
8. Si el mercado está cerrado → estado `QUEUED_MARKET_CLOSED`. El job de apertura la libera.
9. Al recibir el fill → acreditá nominales en `positions`. La diferencia entre precio estimado y real también es residuo: aplicale la política de saldo.

### 5.4 Política de saldo residual (por ruta)

La política sale de la ruta activa **guardada en el `strategy_snapshot`** de la transacción. Si la ruta cambia después, no afecta a transacciones ya procesadas.

Orden de resolución:

1. Política de la hoja que generó el intent (si la tiene).
2. Política de la ruta activa.
3. `fallback_residual` de la estrategia (si no hay ruta activa, o si el intent vino del comercio y no de la ruta).

| Modo | Comportamiento |
|---|---|
| `NEXT_TRANSACTION` | El residuo va a `CARRY_OVER`. En la **próxima transacción de la cuenta** (cualquier comercio), se suma al `investable` y se reparte según el destino de esa compra. |
| `TARGET` | El residuo va a `EARMARKED` y suma al `earmark` del símbolo elegido. Cada vez que se procesa una transacción, el motor revisa los earmarks del usuario. Si un earmark alcanza para `qty ≥ 1`, manda la orden. |
| `TARGET` con FCI | Si el símbolo es un FCI y S4 se confirma, el residuo se suscribe por monto al momento. No se acumula. |

Reglas:

1. El residuo nunca queda sin asignar: siempre termina en `CARRY_OVER`, `EARMARKED` o invertido.
2. El usuario puede liberar un earmark a mano desde `/portafolio`. El saldo vuelve a `INVESTABLE` libre.
3. Si el usuario cambia el `TARGET` de una ruta, los earmarks existentes no se mueven. Se muestran con la ruta que los generó.

Ejemplo `NEXT_TRANSACTION`: compra 1 deja $320 de residuo → `CARRY_OVER = $320`. Compra 2 genera $549,60 → `investable = $869,60`.

### 5.5 Emisión de la tarjeta

1. El usuario debe tener estado `ACTIVE` y DNI validado.
2. Generá el PAN con un BIN de prueba propio + número aleatorio + dígito Luhn.
3. Verificá que el BIN no pertenezca a una red real.
4. Generá vencimiento (+3 años) y CVV. Guardá el CVV hasheado.
5. Mostrá PAN y CVV completos **una sola vez**. Después mostrá solo `last4`.
6. Límite inicial: una tarjeta activa por usuario.

> **ADVERTENCIA.** No uses BINs de Visa, Mastercard ni otras redes. Una tarjeta simulada con BIN real puede confundirse con una tarjeta válida.

### 5.6 Validación de DNI

1. Formato: 7 u 8 dígitos numéricos.
2. Unicidad por `dni_hash`.
3. Validación de identidad real (RENAPER): **fuera del MVP**. Dejá un mock con la misma interfaz.

---

## 6. API del back (contratos principales)

| Método | Ruta | Descripción |
|---|---|---|
| POST | `/auth/register` | Alta con DNI y datos personales. |
| POST | `/auth/login` | Devuelve JWT. |
| GET | `/me` | Perfil, saldos, estrategia activa. |
| POST | `/wallet/top-up` | Carga de saldo simulada. |
| GET | `/wallet/balances` | `SPENDABLE`, `INVESTABLE`, `RESERVED`, `CARRY_OVER`, `EARMARKED`. |
| GET | `/earmarks` | Saldos reservados por símbolo. |
| POST | `/earmarks/:id/release` | Libera un earmark a `INVESTABLE`. |
| POST | `/cards` | Emite la tarjeta. |
| GET | `/cards/me` | Datos enmascarados. |
| PATCH | `/cards/:id/status` | Congelar o reactivar. |
| GET | `/merchants` | Catálogo con instrumento asociado. |
| POST | `/simulator/purchase` | Compra simulada. Header `Idempotency-Key`. |
| GET | `/transactions` | Lista paginada con filtros. |
| GET | `/transactions/:id` | Detalle con traza completa. |
| GET | `/strategy` · PUT `/strategy` | Leer y editar estrategia. |
| POST | `/strategy/preview` | Simula redondeo y destino para un monto y comercio. |
| GET | `/routes` · POST `/routes` | Listar y crear. |
| GET | `/routes/:id` · PUT `/routes/:id` | Leer y editar (con `version`). |
| POST | `/routes/:id/activate` | Marca la ruta activa. |
| GET | `/portfolio` | Posiciones del subledger valuadas. |
| GET | `/market/quote/:symbol` | Cotización vía IOL (cacheada). |
| GET | `/market/search?q=` | Búsqueda de instrumentos. |
| POST | `/chat/sessions` | Crea sesión. |
| POST | `/chat/sessions/:id/messages` | Envía mensaje. Respuesta en SSE. |
| GET | `/admin/reconciliation` | Cruce ómnibus vs subledger. |
| GET | `/admin/orders` | Órdenes con estado y respuesta cruda. |

---

## 7. Pantallas (Next.js)

### 7.1 Mapa de rutas

```
/(public)
  /login
  /registro
/(app)
  /onboarding            → wizard: tarjeta + estrategia
  /dashboard             → chat | lienzo  (pantalla principal)
  /rutas                 → lista de rutas
  /rutas/[id]            → editor de ruta a pantalla completa
  /tarjeta               → tarjeta, saldo, carga
  /movimientos           → lista de compras
  /movimientos/[id]      → traza de una compra
  /portafolio            → posiciones
  /estrategia            → configuración
/(demo)
  /simulador             → POS simulado
/(admin)
  /admin                 → órdenes, reconciliación, mapeo de comercios
```

### 7.2 Detalle por pantalla

**1. `/registro`**
- Campos: DNI, nombre, apellido, fecha de nacimiento, email, contraseña.
- Validación zod compartida con el back.
- shadcn: `Form`, `Input`, `Button`, `Card`, `Sonner`.
- Query: `useMutation(register)`.

**2. `/onboarding`** (wizard de 3 pasos)
1. Emitir tarjeta → muestra PAN y CVV una vez, con botón "Ya lo guardé".
2. Cargar saldo inicial (simulado).
3. Configurar estrategia: nivel de redondeo, monto fijo, modo de destino, ETF por defecto, política de saldo sin ruta (`fallback_residual`). Incluí una **vista previa en vivo** del redondeo con un monto de ejemplo.
- shadcn: `Tabs` o stepper propio, `RadioGroup`, `Slider`, `Select`, `Command` (búsqueda de ETF).

**3. `/dashboard`** (pantalla principal)
- Layout: `ResizablePanelGroup` horizontal. Panel izquierdo 40 %, derecho 60 %.
- Barra superior: saldo `INVESTABLE`, saldo `CARRY_OVER` ("para la próxima compra"), total `EARMARKED`, valor del portafolio, ruta activa (`Select`), botón "Simular compra".
- **Panel izquierdo — Chat**
  - Lista de mensajes con streaming (SSE).
  - Indicadores de tool calls ("Consultando cotización de AAPL…").
  - Mensajes con `route_proposal` muestran una tarjeta: "Ver en lienzo" / "Guardar como ruta".
  - Sugerencias rápidas: "Armame una ruta conservadora", "¿Cómo viene MELI?", "Rebalanceá mi ruta activa".
- **Panel derecho — Lienzo**
  - Árbol de la ruta seleccionada o del borrador del chat.
  - Edición: agregar nodo, borrar, conectar, editar porcentaje, cambiar símbolo.
  - Indicador de validación: suma de porcentajes por nivel, en rojo si no da 100 %.
  - **Nodo "Saldo restante"** fijo junto a la raíz. Al hacer clic abre un `Popover` con dos opciones (`RadioGroup`):
    - "Usar en la próxima compra" → `NEXT_TRANSACTION`.
    - "Comprar algo concreto" → `TARGET`, con buscador de símbolo (`Command`).
  - En cada hoja: opción "Sobrescribir saldo restante" (mismo `Popover`).
  - Acciones: Guardar, Activar, Descartar borrador, Auto-ordenar.
- shadcn: `Resizable`, `ScrollArea`, `Textarea`, `Card`, `Badge`, `Popover`, `Select`, `Tooltip`.

**4. `/rutas`**
- Tabla: nombre, origen (chat/manual), fecha, activa, cantidad de hojas, política de saldo.
- Acciones: abrir, duplicar, activar, borrar.
- shadcn: `DataTable` (TanStack Table), `DropdownMenu`, `AlertDialog`.

**5. `/rutas/[id]`**
- Lienzo a pantalla completa + panel lateral (`Sheet`) con propiedades del nodo seleccionado.
- Panel inferior: pesos efectivos de cada hoja (tabla).

**6. `/tarjeta`**
- Tarjeta enmascarada (`last4`, vencimiento, estado).
- Saldos de la billetera.
- Acciones: congelar/reactivar, cargar saldo.

**7. `/movimientos`**
- Tabla: fecha, comercio, gasto, redondeo, monto fijo, destino, estado.
- Filtros: rango de fechas, estado, comercio.
- `Badge` por estado.

**8. `/movimientos/[id]`** (clave para la demo)
- Línea de tiempo: Compra → Redondeo → Cobertura (fuentes usadas o cancelación) → Resolución de destino (con la regla aplicada) → Orden IOL (número, cantidad, precio) → Acreditación → Saldo residual (a dónde fue: próxima compra o símbolo concreto).
- Si la inversión se canceló: muestra el faltante y los saldos al momento.
- Muestra `carry_in_cents` si la compra usó saldo de transacciones anteriores.
- Muestra el `strategy_snapshot` usado.

**9. `/portafolio`**
- Tabla de posiciones: símbolo, nominales, costo, valuación actual, resultado.
- Distribución por instrumento (gráfico simple).
- Comparación: distribución real vs ruta activa.
- Sección "Saldos reservados": earmarks por símbolo, progreso hacia 1 nominal (`Progress`), botón "Liberar".

**10. `/estrategia`**
- El mismo formulario del onboarding, con vista previa.

**11. `/simulador`**
- Selector de comercio (`Command` con logos), input de monto, botón "Pasar tarjeta".
- Al confirmar: muestra el resultado (aprobada/rechazada, redondeo, destino) y un link a la traza.
- Botones de escenarios: "Compra en McDonald's $1.350,40", "Compra en kiosco (sin cotización)", "Compra fuera de horario", "Compra con saldo justo (inversión cancelada)".

**12. `/admin`**
- Tab Órdenes: estado, respuesta cruda de IOL, reintentar.
- Tab Reconciliación: posición en cuenta ómnibus vs suma de subledgers, diferencias en rojo.
- Tab Comercios: CRUD del mapeo comercio → instrumento.
- Tab MCP: log de tool calls.

### 7.3 Lienzo: librería

| Opción | Pros | Contras |
|---|---|---|
| **React Flow (`@xyflow/react`)** — recomendada | Nodos y aristas con datos tipados. Nodos custom con componentes shadcn. Layout automático con `dagre` o `elkjs`. | Estilo "pizarra" requiere CSS propio. |
| Excalidraw | Estética de pizarra lista. | Es un editor de dibujo libre. Mapear formas a un árbol con porcentajes es frágil. |
| tldraw | Muy flexible. | Licencia con marca de agua o licencia comercial. Verificar antes de usar. |

Recomendación: React Flow para la lógica. Para el look "Excalidraw", usá la fuente Virgil/Excalifont y bordes irregulares en la Etapa 8.

### 7.4 TanStack Query

Convenciones:

1. Creá una fábrica de query keys por dominio:
   ```ts
   export const qk = {
     me: ['me'] as const,
     balances: ['wallet', 'balances'] as const,
     transactions: (f: TxFilters) => ['transactions', f] as const,
     transaction: (id: string) => ['transactions', id] as const,
     routes: ['routes'] as const,
     route: (id: string) => ['routes', id] as const,
     strategy: ['strategy'] as const,
     portfolio: ['portfolio'] as const,
     quote: (s: string) => ['market', 'quote', s] as const,
   };
   ```
2. Un hook por recurso: `useTransactions`, `useRoute`, `useSaveRoute`, etc.
3. Después de `POST /simulator/purchase`: invalidá `balances`, `transactions`, `portfolio` y `earmarks`.
4. Para transacciones en estado no final: `refetchInterval` de 2 s. Cortá el polling en estado final.
5. Edición de rutas: actualización optimista con rollback si el back devuelve conflicto de `version` (409).
6. Cotizaciones: `staleTime` de 15 s.
7. Chat: el streaming va por `fetch` + SSE, **fuera** de Query. Usá Query solo para el historial de sesiones.
8. Prefetch del dashboard en un Server Component con `HydrationBoundary`.

---

## 8. Plan por etapas

Cada etapa tiene entregables y un criterio de aceptación. No avances sin cumplir el criterio.

### Etapa 0 — Validación de supuestos (bloqueante)

Objetivo: confirmar que IOL permite lo que el diseño necesita.

1. Conseguí los requisitos C1–C11 de la sección 2.1.
2. Creá el monorepo, `docker-compose` con Postgres, `CLAUDE.md` y `.claude/settings.json` (sección 12).
3. Escribí un script de spike contra el **simulador de IOL**:
   1. Obtené token y probá el refresh.
   2. Pedí la cotización de un CEDEAR.
   3. Mandá una orden de compra de 1 nominal en la cuenta ómnibus.
   4. Consultá el estado de la orden hasta estado final.
   5. Revisá si existe suscripción a FCI por monto.
   6. Verificá que estén los instrumentos del catálogo (C11).
4. Conectá el MCP de IOL desde un cliente de prueba. Listá las tools y clasificalas: mercado / portafolio / órdenes.
5. Medí el costo de comisión de una orden mínima en el simulador.
6. Documentá los resultados en `docs/iol-spike.md`.

**Criterio:** S1–S6 y C1–C11 confirmados o con plan alternativo escrito.

### Etapa 1 — Usuarios, tarjeta y billetera

1. Módulos `auth`, `users`, `cards`, `wallet`.
2. Ledger de doble partida con test de invariante (suma cero por journal).
3. Cifrado de DNI y PAN. Clave en variable de entorno.
4. Endpoints de la sección 6 correspondientes.

**Criterio:** un usuario se registra con DNI, emite su tarjeta y carga saldo. Los saldos salen del ledger.

### Etapa 2 — Compras y redondeo

1. Módulos `merchants`, `transactions`, `rounding`, `simulator`.
2. Seed de 20–30 comercios, la mitad con instrumento asociado.
3. Idempotencia por `Idempotency-Key`.
4. Máquina de estados hasta `ROUNDED`, incluido `INVESTMENT_CANCELLED`.
5. Cobertura con las tres fuentes y bloqueo por usuario (5.1).
6. Tests unitarios del redondeo: los 4 niveles, múltiplos exactos, montos grandes, monto 0.
7. Tests de cobertura: los 4 casos de la tabla de 5.1 y dos compras simultáneas del mismo usuario.

**Criterio:** una compra simulada debita gasto + redondeo + fijo y deja el monto en `INVESTABLE`. Con saldo insuficiente, la inversión se cancela y los saldos no cambian. Un reintento con la misma clave no duplica.

### Etapa 3 — Estrategias, rutas y asignación

1. Módulos `strategies`, `routes`, `allocation`.
2. Validador del grafo y de `residual` en `/packages/shared`.
3. Cálculo de pesos efectivos.
4. Resolución de destino para los 3 modos.
5. Endpoint `/strategy/preview`.
6. Tests: comercio con y sin instrumento, con y sin ruta, reparto con centavos sobrantes.

**Criterio:** una compra pasa a `ALLOCATED` con intents cuya suma es igual a `investable`.

### Etapa 4 — Ejecución en IOL y subledger

1. Módulos `iol`, `execution`, `portfolio`, `reconciliation`.
2. Cola con pg-boss y los 5 jobs de 3.3.
3. Cálculo de nominales enteros y políticas de saldo por ruta (`NEXT_TRANSACTION`, `TARGET`, `TARGET` con FCI). Tabla y endpoints de `earmarks`.
   Tests: residuo a `CARRY_OVER` consumido en la compra siguiente; earmark que alcanza 1 nominal y dispara la orden; cambio de ruta sin afectar transacciones previas.
4. Manejo de mercado cerrado.
5. Reintentos con backoff. Máximo 3. Después, estado `FAILED` y alerta en admin.
6. Reconciliación ómnibus vs subledger.

**Criterio:** una compra termina en `SETTLED` con nominales en `positions`. La reconciliación da diferencia cero.

> **PRECAUCIÓN.** Protegé el envío de órdenes con un flag `EXECUTION_MODE=iol-sim|paper`. `iol-sim` manda la orden al simulador de IOL. `paper` simula el fill con la cotización, sin llamar a IOL. Usá `paper` para tests automáticos y como respaldo en la demo.

### Etapa 5 — Chat con LLM y MCP

1. Módulos `llm`, `mcp`, `chat`.
2. Interfaz `LlmProvider` + una implementación (proveedor a definir).
3. Cliente MCP con allowlist de tools y auditoría.
4. Tools locales: `get_user_portfolio`, `get_user_strategy`, `propose_route`, `update_route_node`, `set_route_residual`. `propose_route` incluye siempre la política de saldo.
5. `propose_route` valida el grafo antes de devolverlo. Si falla, devuelve el error al LLM para que corrija.
6. Streaming SSE con eventos tipados: `text`, `tool_call`, `tool_result`, `route_proposal`, `error`.
7. Prompt de sistema: rol, límites (no es asesoramiento financiero), formato de rutas.

**Criterio:** el usuario pide "armame una ruta con 60 % tecnología y 40 % índice" y recibe una ruta válida con cotizaciones reales.

### Etapa 6 — Front funcional

Orden de construcción:

1. Base: layout, auth, provider de TanStack Query, cliente HTTP con JWT.
2. `/registro`, `/login`, `/onboarding`.
3. `/simulador` (lo necesitás para probar todo lo demás).
4. `/movimientos` y `/movimientos/[id]`.
5. `/dashboard`: primero el lienzo con ruta guardada, después el chat, después la integración chat → lienzo.
6. `/rutas`, `/rutas/[id]`.
7. `/portafolio`, `/tarjeta`, `/estrategia`.
8. `/admin`.

Usá componentes shadcn sin personalizar en esta etapa.

**Criterio:** el flujo completo funciona desde la UI: registro → tarjeta → estrategia → ruta desde el chat → compra simulada → orden → portafolio.

### Etapa 7 — Endurecimiento para la demo

1. Seed de demo: usuario, tarjeta, 2 rutas, historial de compras.
2. Guion de demo de 3–5 minutos (ver sección 9).
3. Manejo de errores visibles: IOL caído, mercado cerrado, saldo insuficiente.
4. Modo `paper` como respaldo si IOL falla en vivo.
5. Logs estructurados y un `/health` que chequee Postgres, IOL API y MCP.

**Criterio:** el guion se ejecuta 3 veces seguidas sin errores.

### Etapa 8 — Estética

1. Tema shadcn (colores, tipografía, radios).
2. Lienzo con estilo pizarra: fuente manuscrita, bordes irregulares, animación al aplicar un borrador del chat.
3. Animaciones de estado en la traza de la compra.
4. Responsive mínimo (el dashboard dividido apunta a desktop).
5. Estados vacíos y de carga (`Skeleton`).

---

## 9. Guion de demo sugerido

1. Registro con DNI y emisión de la tarjeta (30 s).
2. Estrategia: redondeo a la centena + $500 fijo, modo `MERCHANT_FIRST` (20 s).
3. Chat: "Armame una ruta moderada con tecnología argentina y un índice". La ruta aparece en el lienzo. Editar un porcentaje a mano. Activar (60 s).
4. Simulador: compra en McDonald's $1.350,40 → va a MCD (30 s).
5. Simulador: compra en un kiosco → se reparte según la ruta. El residuo pasa a "próxima compra" (30 s).
6. Simulador: segunda compra → muestra el `carry_in` sumado (20 s).
7. Traza de la compra: redondeo, cobertura, regla aplicada, número de orden IOL (30 s).
8. Simulador: compra con saldo justo → inversión cancelada, saldos intactos (20 s).
9. Portafolio: distribución real vs ruta y saldos reservados (20 s).

---

## 10. Riesgos

| Riesgo | Impacto | Mitigación |
|---|---|---|
| La API de IOL no permite lo previsto | Alto | Etapa 0 bloqueante. Modo `paper` como respaldo. |
| El simulador de IOL difiere de la API real (URL, login, instrumentos) | Medio | Requisitos C8–C11 en Etapa 0. Cliente IOL con URL base configurable. |
| Residuos chicos que nunca llegan a 1 nominal | Medio | `NEXT_TRANSACTION` los suma a la próxima compra. `TARGET` muestra el progreso y permite liberar. |
| Carrera entre compras simultáneas del mismo usuario | Alto | Bloqueo por usuario en la cobertura (5.1). |
| Claude Code lee o filtra credenciales | Alto | Denegar lectura de `.env*` en `.claude/settings.json`. |
| Montos de redondeo no alcanzan para 1 nominal | Alto (la demo no muestra órdenes) | Redondeo a la centena/mil, monto fijo o saldo restante `TARGET` a un FCI. |
| Comisiones mayores que lo invertido | Medio | Mostrar costo estimado. Umbral mínimo de orden configurable. |
| Fuga de datos de la cuenta ómnibus por el chat | Alto | Allowlist de tools MCP. Modo Solo lectura. |
| El LLM genera rutas inválidas | Medio | Validación zod en `propose_route` y reintento con el error. |
| Mercado cerrado durante la demo | Alto | Modo `paper` o demo en horario de mercado. |
| Proveedor de LLM sin soporte MCP remoto | Bajo | El back actúa como cliente MCP. |

---

## 11. Pendientes para el equipo

1. Elegir el proveedor de LLM.
2. Confirmar el ETF por defecto.
3. Conseguir los requisitos de la cuenta IOL (2.1), en especial C2, C3, C8 y C9.

Resueltos en la versión 2: regla de saldo insuficiente (D11), entorno de pruebas (D13), reparto de etapas (D14).

---

## 12. Desarrollo con Claude Code

Todo el código se genera con Claude Code. Esta sección define cómo trabajar para que el resultado sea consistente.

### 12.1 Archivos de base (Etapa 0)

**`CLAUDE.md`** en la raíz. Contenido mínimo:

1. Stack y estructura del monorepo (sección 3.1).
2. Reglas no negociables:
   - Dinero en centavos `bigint`. Nunca `number` ni `float`.
   - Schemas zod en `/packages/shared`. El front y el back los importan de ahí.
   - Todo movimiento de dinero pasa por el ledger (journal que suma cero).
   - Las órdenes a IOL salen solo del módulo `execution`. El chat nunca ordena.
   - Componentes con shadcn (`pnpm dlx shadcn@latest add <componente>`). Fetching con TanStack Query y la fábrica `qk`.
3. Comandos: instalar, levantar Postgres, migrar, correr tests, levantar `web` y `api`.
4. Referencia a este planning: `docs/planning.md`.

**`.claude/settings.json`**:

```json
{
  "permissions": {
    "deny": ["Read(./.env)", "Read(./.env.*)", "Read(./**/.env)", "Read(./**/.env.*)"]
  }
}
```

**`.env.example`** con las variables de 2.1, sin valores.

### 12.2 Flujo por etapa

1. Abrí una sesión nueva por etapa. Una sesión larga acumula contexto y baja la precisión.
2. Pasale la sección de la etapa y las secciones de reglas que toca (ej. Etapa 2 → 4.1, 4.3, 5.1).
3. Pedile primero un plan (modo plan). Revisalo antes de aprobar.
4. Pedile que escriba **primero los tests del criterio de aceptación**. Después, la implementación.
5. No cierres la etapa hasta que los tests pasen y el criterio se cumpla a mano.
6. Al cerrar: commit con el número de etapa y actualización de `docs/iol-spike.md` o del planning si algo cambió.

### 12.3 Paralelismo

Las etapas 1–4 (back) son secuenciales. Dependen del ledger y de la máquina de estados.
Después de la Etapa 3 podés correr en paralelo, en sesiones separadas (git worktrees):

- Etapa 4 (ejecución IOL).
- Etapa 5 (chat + MCP).
- Etapa 6, pasos 1–4 (front base, onboarding, simulador, movimientos).

> **PRECAUCIÓN.** En sesiones paralelas, no edites `/packages/shared` desde dos sesiones a la vez. Los conflictos en schemas rompen front y back.

### 12.4 APIs de proveedores

| Proveedor | Uso | Variable |
|---|---|---|
| IOL API (simulador) | Cotizaciones y órdenes | `IOL_*` |
| IOL MCP | Chat: mercado y análisis | `IOL_MCP_URL` + OAuth |
| LLM (a definir) | Orquestación del chat | `LLM_PROVIDER`, `LLM_API_KEY` |
