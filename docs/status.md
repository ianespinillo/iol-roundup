# Estado del proyecto

El MVP funciona en modo `paper` (sin órdenes reales). La compra real en IOL está implementada pero apagada, y **nunca se probó contra IOL**.

El saldo, las posiciones y los movimientos que se ven en pantalla salen de la **cuenta IOL real** (API nueva). No hay saldo ni historial ficticio: si IOL no está configurado o no responde, la app muestra un error, nunca un valor inventado.

> **Antes de activar órdenes reales:** IOL no es un simulador en esta integración. La billetera de la app es ficticia, pero cada orden gasta dinero real de la cuenta de IOL configurada.

## Qué funciona

| Área | Estado |
|---|---|
| Cuenta IOL real: saldo ARS/USD, posiciones y movimientos | Probado contra la API real (lectura) y con tests |
| Usuarios, tarjeta simulada, billetera y compras con redondeo | Probado con tests de la API |
| Estrategias, rutas y asignación | Probado con tests de la API |
| Ejecución `paper`, portafolio, reconciliación, admin | Probado con tests de la API |
| Buscador de activos (todos, filtrados en el navegador por ticker o nombre) | API probada con IOL simulado; la pantalla no se probó en un navegador |
| Orden de compra real en IOL | Probada solo con IOL simulado |
| Chat (LLM + MCP de solo lectura) | Probado con dobles; nunca contra el LLM ni el MCP reales |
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
| `DEMO_MODE` | `true` habilita el simulador de compras | No |
| `DEFAULT_SYMBOL` | Instrumento por defecto (`SPY`) | No |
| `MARKET_HOURS` | `always` o `byma` (11 a 17, lunes a viernes) | No |
| `IOL_API_BASE_URL`, `IOL_USERNAME`, `IOL_PASSWORD` | Datos de mercado y órdenes de IOL | Solo para usar IOL |
| `IOL_ACCOUNT_BASE_URL` | Host de la API nueva para saldo, posiciones y movimientos (por defecto `https://api.iolinversiones.com`) | No |
| `EXECUTION_MODE` | `paper` (por defecto) o `iol-sim` (órdenes reales) | No |
| `IOL_SEND_ORDERS` | `true` confirma que se envían órdenes reales | Solo con `iol-sim` |
| `IOL_MAX_ORDER_CENTS` | Tope por orden en centavos (por defecto `10000000`, ARS 100.000) | No |
| `IOL_MCP_URL`, `IOL_MCP_TOKEN`, `IOL_MCP_ALLOWED_TOOLS` | Herramientas de mercado del chat | No |
| `LLM_PROVIDER`, `LLM_API_KEY`, `LLM_MODEL` | Chat | Solo para el chat |

## Cómo se leen los saldos

**Cuenta IOL (real).** Sale de la API nueva (`IOL_ACCOUNT_BASE_URL`, por defecto `https://api.iolinversiones.com`) con `IOL_USERNAME` e `IOL_PASSWORD`. Es solo lectura.

| Dato en pantalla | Endpoint de IOL |
|---|---|
| ARS/USD disponible y total (Inicio, Tarjeta) | `GET /broker/accounts/AR/balances` |
| Posiciones reales (Portafolio) | `GET /broker/accounts/AR/positions` |
| Movimientos reales (Movimientos) | `GET /broker/accounts/activities` |
| Nombre del activo de una operación | `GET /broker/accounts/activities/operations` |

Sin credenciales, `/iol/account` y `/iol/activities` responden `503 IOL_NOT_CONFIGURED`. Si IOL falla, `502 IOL_UNAVAILABLE`. Nunca se devuelve un saldo de ejemplo.

**Billetera de demo (ficticia).** Sigue existiendo solo para probar la tarjeta y el redondeo. Se muestra en **Tarjeta → Saldo de demo para compras**, separada de la cuenta IOL.

| Saldo en pantalla | Qué es |
|---|---|
| Disponible para gastar | Lo que paga compras con la tarjeta. Se carga en **Tarjeta**. |
| **Para invertir** | Dinero ya apartado para invertir que todavía no está en una orden. Incluye inversiones pendientes. |
| Para invertir sin asignar | La parte de "Para invertir" que ninguna inversión pendiente reclama. |
| En órdenes | Dinero de órdenes en curso o fallidas. No se libera solo. |
| **Para la próxima compra** | Sobrante que no alcanzó para 1 nominal y se suma a la próxima compra. |
| Saldos reservados por símbolo | Sobrante guardado para un activo puntual. Se compra al juntar 1 nominal, o se puede liberar. |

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
| Con `paper`, no se envía ninguna orden | Igual |

Solo se aceptan símbolos que estén en esas listas.

El **saldo, las posiciones y los movimientos** usan la API nueva (`api.iolinversiones.com`) y no tienen modo ficticio: sin credenciales responden 503.

## Cómo activar órdenes reales

Hacen falta las tres cosas; si falta una, la API no arranca con `iol-sim`:

```
EXECUTION_MODE=iol-sim
IOL_SEND_ORDERS=true
IOL_API_BASE_URL, IOL_USERNAME, IOL_PASSWORD cargadas
```

Antes de hacerlo:

- [ ] **Usar una base nueva** (otro nombre en `DATABASE_URL`, luego `db:migrate` y `db:seed`). Las órdenes en cola e inversiones pendientes creadas en `paper` se enviarían como reales.
- [ ] Poner un `IOL_MAX_ORDER_CENTS` chico para la primera prueba. El tope es por orden; **no hay tope diario**.
- [ ] Tener abierta la cuenta de IOL para comparar cada orden.

Con `iol-sim`, `MARKET_HOURS` pasa a `byma` si no se define.

### Qué hace el sistema al comprar

| Situación | Resultado |
|---|---|
| IOL acepta y devuelve número de operación | Se consulta cada 30 segundos hasta un estado final |
| Ejecución parcial | Se acredita lo comprado; el resto sigue la política de saldo restante |
| Cancelada sin comprar nada | Falla; el dinero queda en órdenes hasta que un admin reintente |
| Supera el tope, es un FCI, o IOL responde 400/401/403/404/422/429 | No se colocó; falla y un admin puede reintentar |
| No se puede iniciar sesión | No se envió nada; se reintenta solo (hasta 3 veces) |
| Timeout, error de red, 5xx, respuesta ilegible, `ok: false` o sin número | **Revisar en IOL**: nunca se reenvía solo |

Para una orden en **Revisar en IOL** (Administración → Órdenes): mirar las operaciones en IOL. Si la orden **no** está, "Reintentar" pide confirmarlo y envía una nueva. Si **está**, no reintentar.

## Qué no está verificado

La especificación pública (`https://api.invertironline.com/v2/swagger`) documenta las rutas y los cuerpos, pero nunca se envió una orden.

| Punto | Qué se supuso |
|---|---|
| **Número de operación en la respuesta de compra** | No está documentado (solo `ok` y `messages`). Se busca `numeroOperacion` o `numero`. Si IOL usa otro nombre, toda orden real queda en "Revisar en IOL". |
| `plazo` | `t1` (24 horas) |
| `validez` | El día de hoy a las 17:00, hora argentina, sin zona |
| `parcialmente_Terminada` | La orden sigue trabajando |
| Cómo se informa un rechazo | No hay estado "rechazada"; se espera `cancelada` |
| Comisiones | `arancelesARS`, o `aranceles` (neto + IVA), o 0,5 % estimado |
| Lista de FCI | Nombres de campo y `moneda` según la especificación, sin ver una respuesta real |
| Renovación del token | La ayuda dice 15 minutos; la prueba devolvió 1200 segundos |
| Permisos de la cuenta para operar por API | Sin probar |

Dos alternativas que conviene evaluar antes de usar dinero real:

- **Sandbox:** la ayuda de IOL menciona un "Entorno de Pruebas (Sandbox API)" con cuenta aparte, pero no publica la URL. Pedirla a IOL es la forma de probar sin riesgo.
- **API nueva** (`api.iolinversiones.com`): documenta `X-Idempotency-Key` y estimación de costos, que resolverían el caso "no sé si se envió". Implica otro login y reescribir el envío.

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
| La cuenta IOL es única (ómnibus) y la ve cualquier usuario con sesión | En la demo es esperable; antes de producción hay que asociar cada usuario a su cuenta |
| La vista previa de estrategia ignora el saldo insuficiente | Muestra una compra que puede cancelarse |
| Admin puede asignar a un comercio un símbolo desconocido por la API | El dinero queda en órdenes |
| El login no tiene límite de intentos | Riesgo de fuerza bruta |
| Cargar saldo funciona con `DEMO_MODE` apagado | Pendiente de confirmar si es lo buscado |
| Límite diario de la tarjeta de ARS 500.000 | Pendiente de confirmar |
| `turbo.json` no pasa `IOL_SEND_ORDERS` ni `IOL_MAX_ORDER_CENTS` del shell a `pnpm dev` | Definirlas en `.env` |

Siguiente paso sugerido: abrir la web y recorrer el flujo en modo `paper`.
