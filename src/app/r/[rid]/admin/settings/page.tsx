import type { Metadata } from "next";
import { getServerSupabase } from "@/lib/supabase/server";
import { SettingsForm } from "@/components/admin/settings-form";

export const metadata: Metadata = { title: "Ajustes" };

export default async function SettingsPage({ params }: { params: Promise<{ rid: string }> }) {
  const { rid } = await params;
  const supabase = await getServerSupabase();
  const [{ data: r }, { data: s }] = await Promise.all([
    supabase.from("restaurants").select("name, slug, logo_path").eq("id", rid).single(),
    supabase.from("restaurant_settings").select("primary_color, ordering_enabled, welcome_message, max_pending_orders_per_session").eq("restaurant_id", rid).single(),
  ]);
  if (!r || !s) return <p className="text-sm text-rose-700">No se pudieron cargar los ajustes.</p>;
  return <SettingsForm restaurantId={rid} restaurant={r} settings={s} />;
}
