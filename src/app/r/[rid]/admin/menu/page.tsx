import type { Metadata } from "next";
import { getServerSupabase } from "@/lib/supabase/server";
import { MenuManager, type AdminCategory } from "@/components/admin/menu-manager";

export const metadata: Metadata = { title: "Carta" };

export default async function MenuPage({ params }: { params: Promise<{ rid: string }> }) {
  const { rid } = await params;
  const supabase = await getServerSupabase();
  const { data, error } = await supabase
    .from("categories")
    .select("id, name, description, sort_order, active, products(id, category_id, name, description, price_cents, image_path, available, active, sort_order, product_allergens(allergen_code))")
    .eq("restaurant_id", rid)
    .order("sort_order")
    .order("name");
  if (error) return <p className="text-sm text-rose-700">No se pudo cargar la carta.</p>;
  const categories = (data ?? []).map((c) => ({
    ...c,
    products: [...c.products].sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name)),
  })) as unknown as AdminCategory[];
  return <MenuManager restaurantId={rid} categories={categories} />;
}
