import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { qrTokenSchema } from "@/lib/domain/schemas";
import { errorCode, friendlyError, type DbErrorLike } from "@/lib/domain/errors";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const GUEST_COOKIE = "tf_gid";

const STATUS_BY_CODE: Record<string, number> = {
  QR_INVALID: 404,
  RATE_LIMITED: 429,
  TOO_MANY_PENDING: 429,
  ORDERING_DISABLED: 409,
  PRODUCT_UNAVAILABLE: 409,
  NOTHING_TO_BILL: 409,
  NO_OPEN_SESSION: 409,
};

export function jsonError(message: string, status: number, code = "ERROR") {
  return NextResponse.json({ error: message, code }, { status, headers: { "Cache-Control": "no-store" } });
}

export function dbError(err: DbErrorLike) {
  const code = errorCode(err);
  const status = STATUS_BY_CODE[code] ?? (code === "UNKNOWN" ? 500 : 400);
  if (status >= 500) console.error("[public-api] error inesperado", err);
  return jsonError(friendlyError(err), status, code);
}

/** Validaciones comunes de las rutas públicas del cliente final. */
export async function publicContext(
  req: NextRequest,
  params: Promise<{ token: string }>,
  limit: { name: string; max: number; windowMs: number },
) {
  const { token } = await params;
  if (!qrTokenSchema.safeParse(token).success) {
    return { error: jsonError("Este código QR no es válido.", 404, "QR_INVALID") };
  }
  const ip = clientIp(req.headers);
  if (!rateLimit(`${limit.name}:${ip}`, limit.max, limit.windowMs)) {
    return { error: jsonError("Demasiadas solicitudes. Espera un momento.", 429, "RATE_LIMITED") };
  }
  const guestId = req.cookies.get(GUEST_COOKIE)?.value ?? null;
  return { token, guestId, supabase: getAdminSupabase() };
}

/** Protección CSRF básica para POST: el Origin debe coincidir con el Host. */
export function sameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  if (!origin) return true; // clientes sin Origin (p. ej. pruebas server-to-server); la cookie es SameSite=Lax
  try {
    return new URL(origin).host === req.headers.get("host");
  } catch {
    return false;
  }
}
