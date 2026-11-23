"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getServerSupabase } from "@/lib/supabase/server";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { memberRole } from "@/lib/auth";
import { categorySchema, productSchema, settingsSchema, staffMemberSchema, tableSchema, uuid } from "@/lib/domain/schemas";
import { friendlyError } from "@/lib/domain/errors";
import { fail, type ActionResult } from "@/lib/action-result";
import { parseMoneyToCents } from "@/lib/utils";

/** Comprobación explícita en servidor: solo OWNER. RLS lo vuelve a verificar. */
async function ownerGuard(rid: string) {
  if (!uuid.safeParse(rid).success) return null;
  const role = await memberRole(rid);
  if (role !== "OWNER") return null;
  return getServerSupabase();
}

const FORBIDDEN = fail("No tienes permiso para esta acción.");

// ---------------------------------------------------------------- Carta
export async function saveCategoryAction(rid: string, id: string | null, input: z.input<typeof categorySchema>): Promise<ActionResult> {
  const supabase = await ownerGuard(rid);
  if (!supabase) return FORBIDDEN;
  const parsed = categorySchema.safeParse(input);
  if (!parsed.success) return fail("Revisa los datos", parsed.error.flatten().fieldErrors);
  const values = { ...parsed.data, description: parsed.data.description || null };
  const res = id
    ? await supabase.from("categories").update(values).eq("id", id).eq("restaurant_id", rid).select("id")
    : await supabase.from("categories").insert({ ...values, restaurant_id: rid }).select("id");
  if (res.error) return fail(friendlyError(res.error));
  if (!res.data?.length) return FORBIDDEN;
  revalidatePath(`/r/${rid}/admin/menu`);
  return { ok: true };
}

export async function deleteCategoryAction(rid: string, id: string): Promise<ActionResult> {
  const supabase = await ownerGuard(rid);
  if (!supabase) return FORBIDDEN;
  const { error } = await supabase.from("categories").delete().eq("id", id).eq("restaurant_id", rid);
  if (error) return fail(error.code === "23503" ? "La categoría tiene productos. Muévelos o elimínalos primero." : friendlyError(error));
  revalidatePath(`/r/${rid}/admin/menu`);
  return { ok: true };
}

export async function saveProductAction(
  rid: string,
  id: string | null,
  input: z.input<typeof productSchema>,
  imagePath: string | null | undefined,
): Promise<ActionResult<{ id: string }>> {
  const supabase = await ownerGuard(rid);
  if (!supabase) return FORBIDDEN;
  const parsed = productSchema.safeParse(input);
  if (!parsed.success) return fail("Revisa los datos", parsed.error.flatten().fieldErrors);
  const price = parseMoneyToCents(parsed.data.price);
  if (price === null) return fail("Precio no válido", { price: ["Precio no válido"] });
  if (imagePath && !imagePath.startsWith(`${rid}/`)) return fail("Imagen no válida");

  const row: Record<string, unknown> = {
    category_id: parsed.data.category_id,
    name: parsed.data.name,
    description: parsed.data.description || null,
    price_cents: price,
    sort_order: parsed.data.sort_order,
    available: parsed.data.available,
    active: parsed.data.active,
  };
  if (imagePath !== undefined) row.image_path = imagePath;

  const res = id
    ? await supabase.from("products").update(row).eq("id", id).eq("restaurant_id", rid).select("id").single()
    : await supabase.from("products").insert({ ...row, restaurant_id: rid }).select("id").single();
  if (res.error) return fail(friendlyError(res.error));
  const productId = res.data.id as string;

  // Alérgenos: sustitución completa
  const del = await supabase.from("product_allergens").delete().eq("product_id", productId).eq("restaurant_id", rid);
  if (del.error) return fail(friendlyError(del.error));
  if (parsed.data.allergens.length) {
    const ins = await supabase.from("product_allergens").insert(
      parsed.data.allergens.map((a) => ({ product_id: productId, restaurant_id: rid, allergen_code: a })),
    );
    if (ins.error) return fail(friendlyError(ins.error));
  }
  revalidatePath(`/r/${rid}/admin/menu`);
  return { ok: true, data: { id: productId } };
}

export async function toggleProductAction(rid: string, id: string, field: "available" | "active", value: boolean): Promise<ActionResult> {
  const supabase = await ownerGuard(rid);
  if (!supabase) return FORBIDDEN;
  const { data, error } = await supabase.from("products").update({ [field]: value }).eq("id", id).eq("restaurant_id", rid).select("id");
  if (error) return fail(friendlyError(error));
  if (!data?.length) return FORBIDDEN;
  revalidatePath(`/r/${rid}/admin/menu`);
  return { ok: true };
}

export async function deleteProductAction(rid: string, id: string): Promise<ActionResult> {
  const supabase = await ownerGuard(rid);
  if (!supabase) return FORBIDDEN;
  const { error } = await supabase.from("products").delete().eq("id", id).eq("restaurant_id", rid);
  if (error) return fail(friendlyError(error));
  revalidatePath(`/r/${rid}/admin/menu`);
  return { ok: true };
}

// ---------------------------------------------------------------- Mesas
export async function saveTableAction(rid: string, id: string | null, input: z.input<typeof tableSchema>): Promise<ActionResult> {
  const supabase = await ownerGuard(rid);
  if (!supabase) return FORBIDDEN;
  const parsed = tableSchema.safeParse(input);
  if (!parsed.success) return fail("Revisa los datos", parsed.error.flatten().fieldErrors);
  const values = { label: parsed.data.label, number: parsed.data.number ?? null, sort_order: parsed.data.number ?? 0 };
  const res = id
    ? await supabase.from("tables").update(values).eq("id", id).eq("restaurant_id", rid).select("id")
    : await supabase.from("tables").insert({ ...values, restaurant_id: rid }).select("id");
  if (res.error) return fail(res.error.code === "23505" ? "Ya existe una mesa con ese nombre o número." : friendlyError(res.error));
  revalidatePath(`/r/${rid}/admin/tables`);
  return { ok: true };
}

export async function setTableActiveAction(rid: string, id: string, active: boolean): Promise<ActionResult> {
  const supabase = await ownerGuard(rid);
  if (!supabase) return FORBIDDEN;
  const { error } = await supabase.from("tables").update({ active }).eq("id", id).eq("restaurant_id", rid);
  if (error) return fail(friendlyError(error));
  revalidatePath(`/r/${rid}/admin/tables`);
  return { ok: true };
}

export async function regenerateTokenAction(rid: string, id: string): Promise<ActionResult> {
  const supabase = await ownerGuard(rid);
  if (!supabase) return FORBIDDEN;
  const { error } = await supabase.rpc("owner_regenerate_table_token", { p_table_id: id });
  if (error) return fail(friendlyError(error));
  revalidatePath(`/r/${rid}/admin/tables`);
  return { ok: true };
}

export async function deleteTableAction(rid: string, id: string): Promise<ActionResult> {
  const supabase = await ownerGuard(rid);
  if (!supabase) return FORBIDDEN;
  const { error } = await supabase.from("tables").delete().eq("id", id).eq("restaurant_id", rid);
  if (error) return fail(error.code === "23503" ? "La mesa tiene historial de pedidos. Desactívala en lugar de eliminarla." : friendlyError(error));
  revalidatePath(`/r/${rid}/admin/tables`);
  return { ok: true };
}

// ---------------------------------------------------------------- Equipo
export async function addStaffAction(rid: string, input: z.input<typeof staffMemberSchema>): Promise<ActionResult> {
  const supabase = await ownerGuard(rid);
  if (!supabase) return FORBIDDEN;
  const parsed = staffMemberSchema.safeParse(input);
  if (!parsed.success) return fail("Revisa los datos", parsed.error.flatten().fieldErrors);
  const { email, password, display_name, role } = parsed.data;
  const admin = getAdminSupabase();

  // Crear la cuenta. Si el email ya existe no se modifica su contraseña.
  let userId: string | null = null;
  const created = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (created.error) {
    if (!/already|registered|exists/i.test(created.error.message)) return fail("No se pudo crear el usuario.");
    const { data: list } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    userId = list?.users.find((u) => u.email?.toLowerCase() === email.toLowerCase())?.id ?? null;
    if (!userId) return fail("El usuario ya existe pero no se pudo localizar.");
  } else {
    userId = created.data.user.id;
  }

  const ins = await admin.from("restaurant_members").insert({ restaurant_id: rid, user_id: userId, role, email, display_name });
  if (ins.error) return fail(ins.error.code === "23505" ? "Esa persona ya forma parte del equipo." : friendlyError(ins.error));

  const { data: me } = await supabase.auth.getUser();
  await admin.from("audit_logs").insert({
    restaurant_id: rid, actor_user_id: me.user?.id, action: "member.added", entity: "restaurant_member", details: { email, role },
  });
  revalidatePath(`/r/${rid}/admin/staff`);
  return { ok: true };
}

export async function updateMemberAction(rid: string, memberId: string, role: "OWNER" | "WAITER" | "KITCHEN", active: boolean): Promise<ActionResult> {
  const supabase = await ownerGuard(rid);
  if (!supabase) return FORBIDDEN;
  const { error } = await supabase.rpc("owner_update_member", { p_member_id: memberId, p_role: role, p_active: active });
  if (error) return fail(friendlyError(error));
  revalidatePath(`/r/${rid}/admin/staff`);
  return { ok: true };
}

// ---------------------------------------------------------------- Ajustes
export async function saveSettingsAction(rid: string, input: z.input<typeof settingsSchema>, logoPath: string | null): Promise<ActionResult> {
  const supabase = await ownerGuard(rid);
  if (!supabase) return FORBIDDEN;
  const parsed = settingsSchema.safeParse(input);
  if (!parsed.success) return fail("Revisa los datos", parsed.error.flatten().fieldErrors);
  const r1 = await supabase.rpc("owner_update_restaurant", { p_restaurant_id: rid, p_name: parsed.data.name, p_logo_path: logoPath });
  if (r1.error) return fail(friendlyError(r1.error));
  const r2 = await supabase.from("restaurant_settings").update({
    primary_color: parsed.data.primary_color,
    ordering_enabled: parsed.data.ordering_enabled,
    welcome_message: parsed.data.welcome_message || null,
    max_pending_orders_per_session: parsed.data.max_pending_orders_per_session,
  }).eq("restaurant_id", rid);
  if (r2.error) return fail(friendlyError(r2.error));
  revalidatePath(`/r/${rid}`, "layout");
  return { ok: true };
}
