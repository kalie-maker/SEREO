"use server";

import { z } from "zod";
import { getServerSupabase } from "@/lib/supabase/server";
import { manualOrderSchema, paymentSchema, transitionSchema, uuid } from "@/lib/domain/schemas";
import { friendlyError } from "@/lib/domain/errors";
import { fail, type ActionResult } from "@/lib/action-result";

// Todas las acciones se ejecutan con la sesión del usuario: la base de datos
// verifica pertenencia al restaurante, rol y transición permitida.

export async function transitionOrderAction(input: z.input<typeof transitionSchema>): Promise<ActionResult> {
  const parsed = transitionSchema.safeParse(input);
  if (!parsed.success) return fail("Datos no válidos");
  const supabase = await getServerSupabase();
  const { error } = await supabase.rpc("staff_transition_order", {
    p_order_id: parsed.data.orderId,
    p_to: parsed.data.to,
    p_reason: parsed.data.reason ?? null,
  });
  if (error) return fail(friendlyError(error));
  return { ok: true };
}

export async function resolveRequestAction(requestId: string): Promise<ActionResult> {
  if (!uuid.safeParse(requestId).success) return fail("Datos no válidos");
  const supabase = await getServerSupabase();
  const { error } = await supabase.rpc("staff_resolve_request", { p_request_id: requestId });
  if (error) return fail(friendlyError(error));
  return { ok: true };
}

export async function registerPaymentAction(input: z.input<typeof paymentSchema>): Promise<ActionResult> {
  const parsed = paymentSchema.safeParse(input);
  if (!parsed.success) return fail("Importe no válido");
  const supabase = await getServerSupabase();
  const { error } = await supabase.rpc("staff_register_payment", {
    p_session_id: parsed.data.sessionId,
    p_amount_cents: parsed.data.amountCents,
    p_method: parsed.data.method,
    p_note: parsed.data.note ?? null,
  });
  if (error) return fail(friendlyError(error));
  return { ok: true };
}

export async function closeSessionAction(sessionId: string): Promise<ActionResult> {
  if (!uuid.safeParse(sessionId).success) return fail("Datos no válidos");
  const supabase = await getServerSupabase();
  const { error } = await supabase.rpc("staff_close_session", { p_session_id: sessionId });
  if (error) return fail(friendlyError(error));
  return { ok: true };
}

export async function manualOrderAction(input: z.input<typeof manualOrderSchema>): Promise<ActionResult<{ orderNumber: number }>> {
  const parsed = manualOrderSchema.safeParse(input);
  if (!parsed.success) return fail("Revisa el pedido");
  const supabase = await getServerSupabase();
  const { data, error } = await supabase.rpc("staff_create_order", {
    p_table_id: parsed.data.tableId,
    p_items: parsed.data.items.map((i) => ({ product_id: i.product_id, quantity: i.quantity, notes: i.notes ?? null })),
    p_idempotency_key: parsed.data.idempotencyKey,
    p_note: parsed.data.note ?? null,
  });
  if (error) return fail(friendlyError(error));
  return { ok: true, data: { orderNumber: data.order_number } };
}
