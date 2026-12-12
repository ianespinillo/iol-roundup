# Spike de IOL (Etapa 0)

Parcial. No registrar acá usuarios, claves ni tokens.

Reproducir las pruebas de solo lectura: `node --env-file=.env scripts/iol-spike.mjs`.

## Verificaciones

- [x] Token y refresh
- [x] Cotización de un CEDEAR
- [ ] Orden de compra de 1 nominal
- [ ] Estado de la orden hasta estado final
- [ ] Suscripción a FCI por monto
- [ ] Instrumentos del catálogo disponibles
- [ ] Tools del MCP clasificadas: mercado / portafolio / órdenes
- [ ] Comisión de una orden mínima
- [ ] Requisitos C1–C11 (planning 2.1)

## Resultados (2026-12-12)

| Tema | Observado |
|---|---|
| S1, C1 | `POST /token` con `grant_type=password` y refresh: HTTP 200. |
| C2, C3 | El login por API funciona sin pasos extra. |
| Token | `expires_in` = 1200 s (20 min). Devuelve `refresh_token`. |
| Cotización | `GET /api/v2/bCBA/Titulos/{símbolo}/Cotizacion`. SPY = $20.740 (2026-12-11, último precio). Sin puntas con el mercado cerrado (sábado). |
| C8 | **Sin resolver.** Se probó contra `api.invertironline.com`, el host de producción. No se enviaron órdenes. |

Pendiente antes de cualquier orden: confirmar que la cuenta y la URL son del simulador.
