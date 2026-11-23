"use server";

import { revalidatePath } from "next/cache";
import { getServerSupabase } from "@/lib/supabase/server";
import { uuid } from "@/lib/domain/schemas";
import { friendlyError } from "@/lib/domain/errors";
import { fail, type ActionResult } from "@/lib/action-result";

export async function setRestaurantStatusAction(id: string, status: "ACTIVE" | "SUSPENDED"): Promise<ActionResult> {
  if (!uuid.safeParse(id).success || !["ACTIVE", "SUSPENDED"].includes(status)) return fail("Datos no válidos");
  const supabase = await getServerSupabase();
  const { error } = await supabase.rpc("superadmin_set_restaurant_status", { p_restaurant_id: id, p_status: status });
  if (error) return fail(friendlyError(error));
  revalidatePath("/superadmin");
  return { ok: true };
}
