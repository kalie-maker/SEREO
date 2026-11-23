/** Traduce los códigos de error de las funciones SQL a mensajes para el usuario. */
const MESSAGES: Record<string, string> = {
  QR_INVALID: "Este código QR no es válido o ha sido desactivado. Pide ayuda al personal.",
  ORDERING_DISABLED: "El restaurante no acepta pedidos desde la carta en este momento.",
  RATE_LIMITED: "Demasiadas solicitudes seguidas. Espera un momento e inténtalo de nuevo.",
  TOO_MANY_PENDING: "Ya hay pedidos de esta mesa pendientes de confirmar. Espera a que el personal los revise.",
  EMPTY_ORDER: "El pedido está vacío.",
  TOO_MANY_LINES: "El pedido tiene demasiadas líneas.",
  INVALID_QUANTITY: "Cantidad no válida.",
  INVALID_NOTE: "La observación es demasiado larga.",
  PRODUCT_NOT_FOUND: "Algún producto ya no existe en la carta. Actualiza la página.",
  PRODUCT_UNAVAILABLE: "Algún producto se ha agotado",
  INVALID_IDEMPOTENCY_KEY: "Solicitud no válida. Actualiza la página.",
  INVALID_GUEST: "Sesión no válida. Vuelve a escanear el QR.",
  NO_OPEN_SESSION: "No hay ninguna cuenta abierta en esta mesa.",
  NOTHING_TO_BILL: "Aún no hay consumiciones confirmadas en la cuenta.",
  ORDER_NOT_FOUND: "Pedido no encontrado.",
  INVALID_TRANSITION: "Ese cambio de estado no está permitido.",
  REASON_REQUIRED: "Indica un motivo (mínimo 3 caracteres).",
  INVALID_REASON: "El motivo es demasiado largo.",
  TABLE_NOT_FOUND: "Mesa no encontrada.",
  RESTAURANT_SUSPENDED: "La cuenta del restaurante está suspendida.",
  REQUEST_NOT_FOUND: "Solicitud no encontrada.",
  SESSION_NOT_FOUND: "Cuenta de mesa no encontrada.",
  SESSION_CLOSED: "La cuenta de esta mesa ya está cerrada.",
  INVALID_AMOUNT: "Importe no válido.",
  AMOUNT_EXCEEDS_DUE: "El importe supera lo pendiente de cobro.",
  SESSION_HAS_OPEN_ORDERS: "Hay pedidos sin entregar o sin revisar. Resuélvelos antes de cerrar la mesa.",
  SESSION_HAS_DUE: "Queda importe pendiente de cobro.",
  NOT_AUTHENTICATED: "Debes iniciar sesión.",
  RESTAURANT_LIMIT: "Has alcanzado el número máximo de restaurantes.",
  SLUG_TAKEN: "Ese identificador ya está en uso.",
  FORBIDDEN: "No tienes permiso para esta acción.",
  INVALID_LOGO_PATH: "Ruta de logotipo no válida.",
  MEMBER_NOT_FOUND: "Empleado no encontrado.",
  LAST_OWNER: "Debe quedar al menos un propietario activo.",
  RESTAURANT_NOT_FOUND: "Restaurante no encontrado.",
};

export interface DbErrorLike {
  message?: string;
  details?: string | null;
  code?: string;
}

export function errorCode(err: DbErrorLike | null | undefined): string {
  const msg = err?.message ?? "";
  const code = msg.split(/\s/)[0];
  return MESSAGES[code] ? code : "UNKNOWN";
}

export function friendlyError(err: DbErrorLike | null | undefined): string {
  if (!err) return "Error desconocido";
  const code = errorCode(err);
  if (code === "PRODUCT_UNAVAILABLE" && err.details) return `${MESSAGES[code]}: ${err.details}.`;
  if (code !== "UNKNOWN") return MESSAGES[code];
  if (err.code === "23505") return "Ya existe un registro con esos datos.";
  if (err.code === "23503") return "No se puede eliminar: hay datos que dependen de este registro.";
  if (err.code === "42501") return "No tienes permiso para esta acción.";
  return "Se ha producido un error. Inténtalo de nuevo.";
}
