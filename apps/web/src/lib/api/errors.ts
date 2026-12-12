import { ApiRequestError } from './http';

const MESSAGES: Record<string, string> = {
  NETWORK: 'No se pudo conectar con el servidor.',
  UNAUTHENTICATED: 'Tu sesión venció. Volvé a ingresar.',
  FORBIDDEN: 'No tenés permiso para hacer esto.',
  USER_BLOCKED: 'Esta cuenta está bloqueada.',
  USER_NOT_ACTIVE: 'Tu cuenta todavía no está activa.',
  INVALID_CREDENTIALS: 'Email o contraseña incorrectos.',
  EMAIL_ALREADY_REGISTERED: 'Ese email ya está registrado.',
  DNI_ALREADY_REGISTERED: 'Ese DNI ya está registrado.',
  IDENTITY_NOT_VERIFIED: 'No pudimos validar tu identidad.',
  VALIDATION_ERROR: 'Revisá los datos ingresados.',
  CARD_NOT_FOUND: 'No tenés una tarjeta.',
  CARD_ALREADY_EXISTS: 'Ya tenés una tarjeta activa.',
  MERCHANT_NOT_FOUND: 'No encontramos el comercio.',
  TRANSACTION_NOT_FOUND: 'No encontramos el movimiento.',
  IDEMPOTENCY_KEY_REUSED: 'Esa operación ya se envió con otros datos.',
  ROUTE_NOT_FOUND: 'No encontramos la ruta.',
  VERSION_CONFLICT: 'La ruta cambió desde que la abriste. La volvimos a cargar.',
  UNKNOWN_SYMBOL: 'Hay un símbolo que no existe.',
  ONLY_CEDEARS: 'Solo se pueden comprar CEDEARs en pesos.',
  SYMBOL_NOT_FOUND: 'No existe ese símbolo.',
  QUOTE_UNAVAILABLE: 'No hay cotización en este momento.',
  EARMARK_NOT_FOUND: 'No encontramos ese saldo reservado.',
  ORDER_NOT_FOUND: 'No encontramos la orden.',
  NOT_RETRYABLE: 'Esta orden no se puede reintentar.',
  LLM_NOT_CONFIGURED: 'El chat no está configurado en el servidor.',
  LLM_UNAVAILABLE: 'El asistente no pudo responder.',
  LLM_REFUSAL: 'El asistente no quiso responder a eso.',
  LLM_TRUNCATED: 'La respuesta era demasiado larga y se cortó.',
  TOOL_LIMIT: 'El asistente usó demasiadas herramientas. Probá con un pedido más simple.',
  CHAT_SESSION_NOT_FOUND: 'No encontramos la conversación.',
  NOT_FOUND: 'El recurso no existe o la función no está habilitada.',
};

export const codeMessage = (code: string | undefined) =>
  (code && MESSAGES[code]) || 'Ocurrió un error en el chat.';

export function errorMessage(error: unknown): string {
  if (!(error instanceof ApiRequestError)) return 'Ocurrió un error inesperado.';
  const base = MESSAGES[error.code] ?? `Ocurrió un error (${error.code}).`;
  const fields = error.issues.map((issue) => issue.path).filter(Boolean);
  return fields.length > 0 ? `${base} Campos: ${fields.join(', ')}.` : base;
}
