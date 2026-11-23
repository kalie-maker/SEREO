import { NextResponse, type NextRequest } from "next/server";
import { dbError, jsonError, publicContext, sameOrigin } from "@/lib/public-api";
import { serviceRequestSchema } from "@/lib/domain/schemas";

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  if (!sameOrigin(req)) return jsonError("Origen no permitido", 403, "FORBIDDEN");
  const ctx = await publicContext(req, params, { name: "requests", max: 10, windowMs: 60_000 });
  if ("error" in ctx) return ctx.error;
  if (!ctx.guestId) return jsonError("Sesión no válida. Vuelve a escanear el QR.", 400, "INVALID_GUEST");

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError("Solicitud no válida", 400, "BAD_REQUEST");
  }
  const parsed = serviceRequestSchema.safeParse(body);
  if (!parsed.success) return jsonError("Solicitud no válida", 400, "VALIDATION");

  const { data, error } = await ctx.supabase.rpc("customer_request_service", {
    p_qr_token: ctx.token,
    p_guest_id: ctx.guestId,
    p_type: parsed.data.type,
  });
  if (error) return dbError(error);
  return NextResponse.json({ ok: true, duplicate: data.duplicate }, { headers: { "Cache-Control": "no-store" } });
}
