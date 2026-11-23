import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getServerSupabase } from "@/lib/supabase/server";
import type { MemberRole, Membership } from "@/lib/domain/types";

export const getCurrentUser = cache(async () => {
  const supabase = await getServerSupabase();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return data.user;
});

export async function requireUser() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  return user;
}

export const getMemberships = cache(async (): Promise<Membership[]> => {
  const user = await getCurrentUser();
  if (!user) return [];
  const supabase = await getServerSupabase();
  const { data } = await supabase
    .from("restaurant_members")
    .select("restaurant_id, role, restaurant:restaurants(id, name, slug, status, logo_path, is_demo)")
    .eq("user_id", user.id)
    .eq("active", true);
  return (data ?? []) as unknown as Membership[];
});

export const isPlatformAdmin = cache(async (): Promise<boolean> => {
  const supabase = await getServerSupabase();
  const { data } = await supabase.rpc("is_platform_admin");
  return data === true;
});

/**
 * Verifica en el servidor que el usuario pertenece al restaurante con uno de los
 * roles indicados. Si no, redirige. La base de datos vuelve a verificarlo (RLS).
 */
export async function requireMember(restaurantId: string, roles?: MemberRole[]) {
  await requireUser();
  const memberships = await getMemberships();
  const m = memberships.find((x) => x.restaurant_id === restaurantId);
  if (!m) redirect("/app");
  if (roles && !roles.includes(m.role)) redirect(homeFor(m));
  return m;
}

export function homeFor(m: Pick<Membership, "restaurant_id" | "role">): string {
  if (m.role === "OWNER") return `/r/${m.restaurant_id}/admin`;
  if (m.role === "KITCHEN") return `/r/${m.restaurant_id}/kitchen`;
  return `/r/${m.restaurant_id}/waiter`;
}

/** Para Server Actions: devuelve el rol o null (sin redirigir). */
export async function memberRole(restaurantId: string): Promise<MemberRole | null> {
  const supabase = await getServerSupabase();
  const { data } = await supabase.rpc("member_role_of", { p_restaurant_id: restaurantId });
  return (data as MemberRole | null) ?? null;
}
