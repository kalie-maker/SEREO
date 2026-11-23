import { NextResponse, type NextRequest } from "next/server";
import { dbError, jsonError, publicContext, sameOrigin } from "@/lib/public-api";
import { placeOrderSchema } from "@/lib/domain/schemas";

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  if (!sameOrigin(req)) return jsonError("Origen no permitido", 403, "FORBIDDEN");
  const ctx = await publicContext(req, params, { name: "orders", max: 10, windowMs: 60_000 });
  if ("error" in ctx) return ctx.error;
  if (!ctx.guestId) return jsonError("Sesión no válida. Vuelve a escanear el QR.", 400, "INVALID_GUEST");

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return jsonError("Solicitud no válida", 400, "BAD_REQUEST");
  }
  const parsed = placeOrderSchema.safeParse(body);
  if (!parsed.success) return jsonError("Revisa el pedido: hay datos no válidos.", 400, "VALIDATION");

  const { data, error } = await ctx.supabase.rpc("customer_place_order", {
    p_qr_token: ctx.token,
    p_guest_id: ctx.guestId,
    p_idempotency_key: parsed.data.idempotency_key,
    p_items: parsed.data.items.map((i) => ({ product_id: i.product_id, quantity: i.quantity, notes: i.notes ?? null })),
    p_note: parsed.data.note ?? null,
  });
  if (error) return dbError(error);
  return NextResponse.json(
    { order_id: data.order_id, order_number: data.order_number, total_cents: data.total_cents, status: data.status, duplicate: data.duplicate },
    { status: data.duplicate ? 200 : 201, headers: { "Cache-Control": "no-store" } },
  );
}
