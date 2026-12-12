# Estado del proyecto

El MVP funciona en modo `paper` (sin órdenes reales). La pantalla **Operar** permite comprar y vender en la cuenta IOL real, pero está apagada hasta activar los dos switches (`EXECUTION_MODE=iol-sim` e `IOL_SEND_ORDERS=true`).

El saldo, las posiciones y los movimientos de la **cuenta IOL real** salen de la API nueva. No hay saldo ni historial ficticio de IOL: si IOL no está configurado o no responde, la app muestra un error, nunca un valor inventado. La **tarjeta demo** tiene su propio saldo ficticio, separado de IOL, y es el que paga las compras simuladas.

> **Antes de activar órdenes reales:** IOL no es un simulador en esta integración. Cada orden gasta dinero real de la cuenta de IOL configurada.

## Qué funciona

| Área | Estado |
|---|---|
| Cuenta IOL real: saldo ARS/USD, posiciones y movimientos | Probado contra la API real (lectura) y con tests |
| **Operar** (oculta en esta demo) | Datos y estimación probados contra la API real; el envío de órdenes solo con dobles (nunca se envió una orden real) |
| **Chat de Inicio**: asesor de inversiones y rutas | Crea y modifica rutas con permiso explícito; probado con el LLM falso y con DeepSeek/Anthropic implementados |
| **Hacer compras**: tarjeta demo, tiendas y redondeo desde IOL | Probado en vivo con una orden real: MCD 2 (orden 25040); el saldo de IOL bajó y la posición apareció en Portafolio |
| Portafolio: invertido + acumulado | Muestra posiciones de IOL y el redondeo pendiente (carry, earmarks, en órdenes) |
| Movimientos: compras + cuenta IOL | Pestañas con las compras de la tarjeta y los movimientos reales de IOL |
| Estrategia: ruta activa | Para "Porcentaje al comercio" y "Solo rutas" se elige y activa la ruta |
| Estrategias, rutas y asignación | Probado con tests de la API |
| Ejecución `paper`, portafolio, reconciliación, admin | Probado con tests de la API |
| Buscador de activos (todos, filtrados en el navegador por ticker o nombre) | API probada con IOL simulado; la pantalla no se probó en un navegador |
| Orden de compra real en IOL | Probada solo con IOL simulado |
| Chat (LLM + MCP de solo lectura) | Anthropic y DeepSeek implementados; probados con dobles, nunca contra el proveedor real |
| Web | Compila y pasa el chequeo de tipos; sin tests y sin prueba en navegador |

## Cómo correrlo y detenerlo

1. `cp env.example .env` y completar los valores.
2. `pnpm install`
3. `pnpm db:up`
4. `pnpm db:migrate && pnpm db:seed` (repetir `db:migrate` después de actualizar el código)
5. `pnpm dev` (web en `http://localhost:3000`, API en `http://localhost:3001`)

Para detenerlo: `Ctrl+C` en la terminal de `pnpm dev` y `pnpm db:down` para la base (los datos se conservan).

Para ver la administración: registrarse y luego `pnpm db:make-admin <email>`.

## Variables de entorno

Los valores van en `.env`; nunca se suben al repositorio.

| Variable | Para qué | Obligatoria |
|---|---|---|
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB` | Base de docker-compose | Sí |
| `DATABASE_URL` | Conexión de la API | Sí |
| `TEST_DATABASE_URL` | Base de los tests e2e (se borra) | No |
| `JWT_SECRET` | Sesiones, 32 caracteres o más | Sí |
| `DATA_ENCRYPTION_KEY` | 32 bytes en base64 o hex | Sí |
| `PORT`, `WEB_ORIGIN` | Servidor | No |
| `DEMO_MODE` | `true` habilita el endpoint del POS (la pantalla ya existe) | No |
| `CARD_DEMO_UNLIMITED` | `true` (por defecto): la tarjeta demo se auto-fonda y no rechaza por saldo; el redondeo sale de IOL | No |
| `ROUNDUP_EXECUTION` | `iol-demo` (por defecto) manda el redondeo a la cuenta demo; `paper` simula | No |
| `DEFAULT_SYMBOL` | Instrumento por defecto (`SPY`) | No |
| `MARKET_HOURS` | `always` (por defecto en la demo) o `byma` (11 a 17, lunes a viernes) | No |
| `IOL_API_BASE_URL`, `IOL_USERNAME`, `IOL_PASSWORD` | Datos de mercado y órdenes de IOL | Solo para usar IOL |
| `IOL_ACCOUNT_BASE_URL` | Host de la API nueva para saldo, posiciones y movimientos (por defecto `https://api.iolinversiones.com`) | No |
| `EXECUTION_MODE` | `paper` (por defecto) o `iol-sim` (órdenes reales) | No |
| `IOL_SEND_ORDERS` | `true` confirma que se envían órdenes reales | Solo con `iol-sim` |
| `IOL_MAX_ORDER_CENTS` | Tope por orden en centavos (por defecto `1000000000`, ARS 10.000.000 de la demo) | No |
| `IOL_MCP_URL`, `IOL_MCP_TOKEN`, `IOL_MCP_ALLOWED_TOOLS` | Herramientas de mercado del chat | No |
| `LLM_PROVIDER` | `deepseek` (por defecto, `deepseek-flash` = V4.1 Flash) o `anthropic` (`claude-opus-5-5`) | No |
| `LLM_API_KEY` | Clave del proveedor; sin ella el chat responde 503 | Solo para el chat |
| `LLM_MODEL` | Opcional: `claude-opus-5-5` (Anthropic) o `deepseek-flash` (DeepSeek V4.1 Flash) | No |

## Cómo se leen los saldos

**Cuenta IOL (real).** La API lee la cuenta nueva (`IOL_ACCOUNT_BASE_URL`, por defecto `https://api.iolinversiones.com`) con `IOL_USERNAME` e `IOL_PASSWORD`. **El front no muestra el saldo disponible**: solo muestra posiciones y movimientos. El saldo disponible se usa para las inversiones.

| Dato | Endpoint de IOL |
|---|---|
| Saldo disponible (uso interno, no se muestra) | `GET /broker/accounts/AR/balances` |
| Posiciones (Portafolio) | `GET /broker/accounts/AR/positions` |
| Movimientos (Movimientos) | `GET /broker/accounts/activities` |
| Nombre del activo de una operación | `GET /broker/accounts/activities/operations` |

Sin credenciales, `/iol/account` y `/iol/activities` responden `503 IOL_NOT_CONFIGURED`. Si IOL falla, `502 IOL_UNAVAILABLE`. Nunca se devuelve un saldo de ejemplo.

**Saldo de la tarjeta (demo).** Es dinero ficticio y no es de IOL. En la demo es **infinito**: el banco de demo la recarga sola cuando no alcanza y **el saldo no se muestra en el front**. **El redondeo no sale de este saldo:** sale de la cuenta IOL (`CARD_DEMO_UNLIMITED=true`, por defecto).

Con `CARD_DEMO_UNLIMITED=false` vuelve la cobertura acotada del planning 5.1 (SPENDABLE, CARRY_OVER, INVESTABLE y los rechazos por saldo). Los tests la usan para probar esas reglas.

## Hacer compras (tarjeta demo)

La pantalla **Hacer compras** reemplaza al viejo simulador:

- Cada tienda es un cuadrado seleccionable; muestra el nombre y el activo asociado.
- Elegida la tienda, se paga con un checkout de la propia tienda, en pesos.
- La compra se paga con la tarjeta demo, que no muestra saldo y siempre tiene lo necesario.
- El redondeo (redondeo + monto fijo) se fondea desde IOL: `fundingBreakdown.iolCents`, visible en el recibo y en la traza.
- La tarjeta no aplica el límite diario en modo demo.
- El resultado muestra estado, redondeo, destino, "Redondeo desde IOL" y el link a la traza.

La compra es la del POS. Por defecto (`ROUNDUP_EXECUTION=iol-demo`) el redondeo se manda a la **cuenta demo de IOL** cuando alcanza para un nominal; si no alcanza, queda acumulado. Con `ROUNDUP_EXECUTION=paper` se simula el fill.

## Chat de Inicio (asesor de rutas)

El chat del dashboard es el asistente de la demo:

- Solo responde sobre inversiones y sobre crear o modificar rutas. Fuera de eso, rechaza y vuelve al tema.
- Antes de llamar a `propose_route`, `update_route_node` o `set_route_residual`, **pide permiso y espera un sí**. El backend además bloquea esas tools si el último mensaje del usuario no es una confirmación.
- Si el usuario no sabe qué armar, pregunta por ETFs, acciones, CEDEARs, sectores, riesgo o diversificación y arma la ruta con las respuestas.
- Después del permiso puede guardar la ruta (`propose_route` con `save:true`) o dejar solo un borrador. La ruta guardada se puede editar en el lienzo; modificarla vuelve a pedir permiso.
- No compra, no vende y no mueve dinero. Las órdenes salen solo del motor de ejecución.

## Operar (oculta en esta demo)

La pantalla **Operar** está oculta en esta demo; el código y los endpoints quedan. Usa la API nueva (`api.iolinversiones.com`) y permite:

| Acción | Detalle |
|---|---|
| Buscar | Argentina: acciones, CEDEARs, ETFs, opciones, bonos y obligaciones negociables por panel. EE.UU.: ADRs por panel, o cualquier ticker (AAPL, MSFT) con mercado NASDAQ/NYSE. |
| Cuenta | El activo trae su moneda (ARS o USD); el saldo de esa moneda paga la operación. |
| Orden | Compra o venta; límite o mercado; cantidad o monto; liquidación T0/T1/T2; vencimiento. |
| Costo | `POST /broker/orders/estimate`: monto, comisión, IVA y derechos de mercado. |
| Envío | `POST /broker/orders` con `X-Idempotency-Key`. El tope por orden es `IOL_MAX_ORDER_CENTS`. |
| Estado | Se lee de `GET /broker/accounts/activities/operations` (puede tardar en aparecer). |
| Cancelar | `DELETE /broker/orders/{order_id}` solo para órdenes pendientes. |

La pantalla **no muestra el saldo disponible** de la cuenta IOL; sí muestra la estimación del costo de la orden.

Reglas de seguridad:

- Sin `EXECUTION_MODE=iol-sim` **e** `IOL_SEND_ORDERS=true` no se envía nada: la orden responde `409 TRADING_DISABLED` y la pantalla muestra el motivo. Consultar y estimar funciona igual.
- Nunca se reintenta una orden sola. Un timeout, un 5xx o una respuesta ilegible se muestran como **"no sabemos si se envió"** y hay que revisar IOL.
- El número de orden que devuelve la API nueva (`order_id`) no se probó con una orden real; en la primera prueba hay que comparar con IOL.
- No hay tope diario, solo el tope por orden.

Los saldos acumulados se muestran en **Portafolio** (invertido vs. acumulado). El saldo disponible de IOL y el de la tarjeta no se muestran.

| Saldo acumulado (Portafolio) | Qué es |
|---|---|
| **Para invertir** | Dinero ya apartado para invertir que todavía no está en una orden. Incluye inversiones pendientes. |
| Para invertir sin asignar | La parte de "Para invertir" que ninguna inversión pendiente reclama. |
| En órdenes | Dinero de órdenes en curso o fallidas. No se libera solo. |
| **Para la próxima compra** | Sobrante que no alcanzó para 1 nominal y se suma a la próxima compra. |
| Saldos reservados por símbolo | Sobrante guardado para un activo puntual. Se compra al juntar 1 nominal, o se puede liberar. |

## Portafolio

- **Invertido**: valor de mercado de las posiciones de IOL.
- **Acumulado para invertir**: redondeo que todavía no está en una posición (listo para invertir + en órdenes + próxima compra + reservado por símbolo).
- **Total**: invertido + acumulado. El detalle y los earmarks se muestran debajo.

## Movimientos

Dos pestañas: **Compras** (las compras de la tarjeta, con redondeo, monto fijo, destino y link a la traza) y **Cuenta IOL** (los movimientos reales de IOL).

## Estrategia

Cuando el destino es **Porcentaje al comercio** o **Solo rutas**, el formulario muestra la **ruta activa**. Al elegirla se activa en el acto; sin ruta, el guardado queda bloqueado y se ofrece crearla en Rutas.

## Cómo crear una ruta

1. Ir a **Rutas** y elegir **Nueva ruta** (también se puede desde **Inicio**).
2. En la barra superior, **Agregar instrumento** abre el buscador con todos los activos; **Agregar grupo** pide un nombre.
3. Los botones agregan debajo del grupo seleccionado. Sin selección, o con un instrumento seleccionado, agregan en la raíz. El panel del nodo conserva las mismas acciones.
4. Ajustar los porcentajes: los hijos de cada nodo deben sumar 100 % y todo grupo necesita al menos un instrumento.
5. Elegir qué hacer con el saldo restante (próxima compra o un activo concreto).
6. **Guardar** y **Activar**. La estrategia (**Estrategia**) define si manda la ruta, el comercio o ambos.

## Cómo está conectado IOL

| Con las tres variables `IOL_*` | Sin ellas |
|---|---|
| Lista de activos de acciones, CEDEARs y FCI, solo en pesos (caché de 5 minutos) | Catálogo ficticio de 15 activos |
| Cotizaciones reales (caché de 20 segundos); los FCI usan el valor de la lista | Precios inventados fijos |
| El redondeo ejecuta en la cuenta demo (`ROUNDUP_EXECUTION=iol-demo`) | Sin credenciales hay que usar `ROUNDUP_EXECUTION=paper` |

Solo se aceptan símbolos que estén en esas listas.

La **cuenta, las posiciones y los movimientos** usan la API nueva (`api.iolinversiones.com`) y no tienen modo ficticio: sin credenciales responden 503. El front **no muestra el saldo disponible**; en Portafolio muestra lo invertido y lo acumulado. El redondeo ejecuta en la cuenta demo por defecto (`ROUNDUP_EXECUTION=iol-demo`); Operar está oculta.

## Cómo se ejecutan las inversiones

El redondeo usa la cuenta demo de IOL por defecto:

```
ROUNDUP_EXECUTION=iol-demo
```

Manda una compra a la API nueva (misma cuenta demo que Operar) cuando el redondeo + monto fijo alcanza para un nominal. **Planifica y limita con la cotización de la API nueva**, no con la API vieja. Si no alcanza, el dinero queda acumulado (carry-over, earmark o reservado) y se ve en Portafolio. El id de la orden es el `X-Idempotency-Key`. El horario de la demo es `always` salvo que se defina `MARKET_HOURS`. El tope por orden es `IOL_MAX_ORDER_CENTS`.

Verificado: compra real de MCD 2, orden 25040, ejecutada a $21.009,20. El saldo ARS de IOL bajó a $9.957.771,51 y apareció la posición MCD en Portafolio.

Para simular sin mandar órdenes, `ROUNDUP_EXECUTION=paper`.

La pantalla **Operar** está oculta; si se usara, sus órdenes siguen con `EXECUTION_MODE=iol-sim` + `IOL_SEND_ORDERS=true`. `IOL_API_BASE_URL` (API vieja) sigue haciendo falta para las cotizaciones del motor.

Antes de hacerlo:

- [ ] **Usar una base nueva** (otro nombre en `DATABASE_URL`, luego `db:migrate` y `db:seed`). Las órdenes en cola e inversiones pendientes creadas en `paper` se enviarían como reales.
- [ ] Poner un `IOL_MAX_ORDER_CENTS` chico para la primera prueba. El tope es por orden; **no hay tope diario**.
- [ ] Tener abierta la cuenta de IOL para comparar cada orden, incluida la primera orden manual de Operar.
- [ ] Empezar con una orden chica y a límite, no a mercado.

Con `iol-sim`, `MARKET_HOURS` pasa a `byma` si no se define.

Las órdenes del redondeo se guardan en la tabla `orders`; el estado final se lee de las operaciones de IOL. Una orden recién enviada puede tardar en aparecer.

### Qué hace el sistema al comprar

| Situación | Resultado |
|---|---|
| IOL acepta y devuelve `order_id` | Se consulta cada 30 segundos en las operaciones hasta un estado final |
| Ejecución parcial | Se acredita lo comprado; el resto sigue la política de saldo restante |
| Cancelada sin comprar nada | Falla; el dinero queda en órdenes hasta que un admin reintente |
| Supera el tope, es un FCI, o IOL responde 400/401/403/404/422/429 | No se colocó; falla y un admin puede reintentar |
| No se puede iniciar sesión | No se envió nada; se reintenta solo (hasta 3 veces) |
| Timeout, error de red, 5xx o respuesta ilegible | **Revisar en IOL**: nunca se reenvía solo |

Para una orden en **Revisar en IOL** (Administración → Órdenes): mirar las operaciones en IOL. Si la orden **no** está, "Reintentar" pide confirmarlo y envía una nueva. Si **está**, no reintentar.

## Qué no está verificado

Se envió una orden real de redondeo de prueba: **MCD 2, orden 25040**, ejecutada en la cuenta demo. Las órdenes manuales de Operar siguen sin probarse porque la pantalla está oculta.

| Punto | Qué se supuso |
|---|---|
| **Orden manual en la API nueva** | Operar está oculta; el redondeo ya usó `POST /broker/orders` con éxito (MCD 2, orden 25040). |
| **Estado de una orden manual** | Se lee de `/broker/accounts/activities/operations`; puede tardar o no aparecer si la orden todavía no se procesó. |
| **Screener de EE.UU.** | Solo el panel de ADRs responde; acciones y ETFs de EE.UU. dan 500. Por eso se ofrece búsqueda directa por ticker con mercado NASDAQ/NYSE. |
| **Redondeo real** | Verificado con MCD 2 (orden 25040): fill a $21.009,20, saldo y posición actualizados. |
| `order_id` | La API nueva devolvió `25040`; se guarda como número y la operación se sigue en `/broker/accounts/activities/operations`. |
| Estados de una orden | Se leen de `/broker/accounts/activities/operations`; una orden recién enviada puede tardar en aparecer. |
| Comisiones | 0,5 % estimado cuando la operación no informa aranceles. |
| Lista de FCI | Nombres de campo y `moneda` según la especificación, sin ver una respuesta real. Los FCI no se envían por la API de órdenes. |
| Renovación del token | La ayuda dice 15 minutos; la prueba devolvió 1200 segundos. |
| Permisos de la cuenta para operar por API | Sin probar. |

Antes de usar dinero real:

- **Sandbox:** la ayuda de IOL menciona un "Entorno de Pruebas (Sandbox API)" con cuenta aparte, pero no publica la URL. Pedirla a IOL es la forma de probar sin riesgo.
- **API nueva** (`api.iolinversiones.com`): ya se usa para cuenta, datos y Operar. Tiene `X-Idempotency-Key` y estimación de costos, que cubren el caso "no sé si se envió". Igual falta la primera orden real.

## Chat (LLM)

- `LLM_PROVIDER` es `deepseek` (por defecto, `deepseek-flash` = V4.1 Flash) o `anthropic` (`claude-opus-5-5`).
- `LLM_API_KEY` es la clave del proveedor. Sin clave, la API arranca y el chat responde `503 LLM_NOT_CONFIGURED`.
- `LLM_MODEL` es opcional: `claude-opus-5-5` para Anthropic y `deepseek-flash` para DeepSeek (DeepSeek-V4.1-Flash-1017).
- DeepSeek usa su API compatible con OpenAI; el back le pasa las tools locales y las del MCP y ejecuta las llamadas.
- No se probó contra ninguno de los dos proveedores reales.

## Problemas abiertos

| Problema | Efecto |
|---|---|
| Una orden en revisión que sí se colocó no se puede registrar en la app | El dinero queda en órdenes y la posición no aparece |
| Si el costo real supera lo reservado (comisión mayor a la estimada) | La liquidación falla y queda para revisión manual |
| Cuatro consultas de estado fallidas seguidas | La inversión queda fallida; "Reintentar" solo vuelve a consultar |
| Volver a `paper` con órdenes reales en curso | La app no puede seguirlas; revisarlas en IOL |
| Los FCI no se suscriben en modo real | La inversión falla sin enviarse |
| Los FCI usan cantidades enteras y precio en centavos | Aproximado frente a las cuotapartes reales |
| Montos chicos no alcanzan para 1 nominal | Quedan como sobrante |
| La cuenta IOL es única (ómnibus) y la opera cualquier usuario con sesión | En la demo es esperable; antes de producción hay que asociar cada usuario a su cuenta |
| El saldo disponible de IOL y el de la tarjeta no se muestran | Es a pedido de la demo; no se puede saber cuánto queda desde la UI |
| En `paper`, el redondeo es simulado; la cuenta demo de IOL no cambia | Para usar verdaderamente el dinero demo, activar los dos switches |
| Las órdenes manuales no se guardan en la base de la app | El estado depende de IOL y puede tardar en aparecer |
| El screener de EE.UU. solo lista ADRs | Las otras acciones de EE.UU. se buscan por ticker |
| La vista previa de estrategia ignora el saldo insuficiente | Muestra una compra que puede cancelarse (motor de redondeo, sin UI) |
| Admin puede asignar a un comercio un símbolo desconocido por la API | El dinero queda en órdenes (motor de redondeo, sin UI) |
| El login no tiene límite de intentos | Riesgo de fuerza bruta |

Siguiente paso sugerido: probar el **chat de Inicio** creando/modificando una ruta con permiso, hacer una compra en **Hacer compras** y revisar **Portafolio** (invertido/acumulado) y **Movimientos** (compras + cuenta IOL). El redondeo ya usa la cuenta demo por defecto; comparar la primera orden en IOL.
