import type { Metadata } from "next";
import { getServerSupabase } from "@/lib/supabase/server";
import { StaffManager } from "@/components/admin/staff-manager";

export const metadata: Metadata = { title: "Equipo" };

export default async function StaffPage({ params }: { params: Promise<{ rid: string }> }) {
  const { rid } = await params;
  const supabase = await getServerSupabase();
  const [{ data, error }, { data: me }] = await Promise.all([
    supabase.from("restaurant_members").select("id, user_id, role, email, display_name, active, created_at").eq("restaurant_id", rid).order("created_at"),
    supabase.auth.getUser(),
  ]);
  if (error) return <p className="text-sm text-rose-700">No se pudo cargar el equipo.</p>;
  return <StaffManager restaurantId={rid} members={data ?? []} currentUserId={me.user?.id ?? ""} />;
}
