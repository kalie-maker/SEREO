import type { Metadata } from "next";
import { getServerSupabase } from "@/lib/supabase/server";
import { appBaseUrl } from "@/lib/app-url";
import { TablesManager } from "@/components/admin/tables-manager";

export const metadata: Metadata = { title: "Mesas y QR" };

export default async function TablesPage({ params }: { params: Promise<{ rid: string }> }) {
  const { rid } = await params;
  const supabase = await getServerSupabase();
  const { data: restaurant } = await supabase.from("restaurants").select("name").eq("id", rid).single();
  const { data, error } = await supabase
    .from("tables")
    .select("id, label, number, qr_token, active, token_rotated_at")
    .eq("restaurant_id", rid)
    .order("sort_order")
    .order("label");
  if (error) return <p className="text-sm text-rose-700">No se pudieron cargar las mesas.</p>;
  return <TablesManager restaurantId={rid} restaurantName={restaurant?.name ?? ""} tables={data ?? []} baseUrl={await appBaseUrl()} />;
}
