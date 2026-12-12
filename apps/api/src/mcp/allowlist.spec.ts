import { isAllowedTool } from './allowlist.js';

const allowed = new Set(['get_quote', 'get_portfolio', 'place_order', 'get_news']);

describe('MCP tool allowlist', () => {
  it('lets through only the listed market-data tools', () => {
    expect(isAllowedTool({ name: 'get_quote' }, allowed)).toBe(true);
    expect(isAllowedTool({ name: 'get_fundamentals' }, allowed)).toBe(false);
  });

  it('denies everything when nothing is listed', () => {
    expect(isAllowedTool({ name: 'get_quote' }, new Set())).toBe(false);
  });

  it.each([
    'get_portfolio',
    'obtener_portafolio',
    'consultar_cartera',
    'get_account_balance',
    'estado_de_cuenta',
    'consultar_saldo',
    'place_order',
    'listar_ordenes',
    'mis_operaciones',
    'comprar_titulo',
    'vender',
    'suscribir_fci',
    'rescatar_fci',
    'getPositions',
    'transferir',
  ])('denies %s even when it is listed', (name) => {
    expect(isAllowedTool({ name }, new Set([name]))).toBe(false);
  });

  it('denies a listed tool that declares it writes', () => {
    expect(
      isAllowedTool(
        { name: 'get_quote', annotations: { readOnlyHint: false } },
        allowed,
      ),
    ).toBe(false);
    expect(
      isAllowedTool(
        { name: 'get_quote', annotations: { destructiveHint: true } },
        allowed,
      ),
    ).toBe(false);
  });
});
