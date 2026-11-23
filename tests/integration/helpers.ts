import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";

config({ path: ".env.local" });

export const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
export const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
export const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const PASSWORD = "Test-Password-12345";

export const admin = createClient(URL, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });
export const anon = () => createClient(URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } });

export async function createUser(email: string): Promise<{ id: string; client: SupabaseClient }> {
  const { data, error } = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  if (error) throw error;
  const client = anon();
  const { error: e2 } = await client.auth.signInWithPassword({ email, password: PASSWORD });
  if (e2) throw e2;
  return { id: data.user.id, client };
}

export interface TestRestaurant {
  id: string;
  owner: SupabaseClient;
  waiter: SupabaseClient;
  kitchen: SupabaseClient;
  outsider: SupabaseClient;
  tables: { id: string; qr_token: string; label: string }[];
  products: { id: string; name: string; price_cents: number }[];
  categoryId: string;
}

/** Crea un restaurante aislado con 3 miembros, 2 mesas y 3 productos. */
export async function createTestRestaurant(prefix = "t"): Promise<TestRestaurant> {
  const tag = `${prefix}${randomUUID().slice(0, 8)}`;
  const owner = await createUser(`owner-${tag}@test.local`);
  const waiter = await createUser(`waiter-${tag}@test.local`);
  const kitchen = await createUser(`kitchen-${tag}@test.local`);
  const outsider = await createUser(`outsider-${tag}@test.local`);

  const { data: rid, error } = await owner.client.rpc("create_restaurant", { p_name: `R ${tag}`, p_slug: `r-${tag}` });
  if (error) throw error;
  const restaurantId = rid as string;
  const ins = await admin.from("restaurant_members").insert([
    { restaurant_id: restaurantId, user_id: waiter.id, role: "WAITER" },
    { restaurant_id: restaurantId, user_id: kitchen.id, role: "KITCHEN" },
  ]);
  if (ins.error) throw ins.error;

  const t = await owner.client.from("tables").insert([
    { restaurant_id: restaurantId, label: "Mesa 1", number: 1 },
    { restaurant_id: restaurantId, label: "Mesa 2", number: 2 },
  ]).select("id, qr_token, label");
  if (t.error) throw t.error;

  const c = await owner.client.from("categories").insert({ restaurant_id: restaurantId, name: "Todo" }).select("id").single();
  if (c.error) throw c.error;
  const p = await owner.client.from("products").insert([
    { restaurant_id: restaurantId, category_id: c.data.id, name: "Agua", price_cents: 200 },
    { restaurant_id: restaurantId, category_id: c.data.id, name: "Cerveza", price_cents: 250 },
    { restaurant_id: restaurantId, category_id: c.data.id, name: "Hamburguesa", price_cents: 1450 },
  ]).select("id, name, price_cents");
  if (p.error) throw p.error;

  return {
    id: restaurantId,
    owner: owner.client,
    waiter: waiter.client,
    kitchen: kitchen.client,
    outsider: outsider.client,
    tables: t.data!,
    products: p.data!,
    categoryId: c.data.id,
  };
}

export const guestId = () => `g_${randomUUID().replace(/-/g, "")}`;
export const idemKey = () => `k_${randomUUID().replace(/-/g, "")}`;

export function placeOrder(qr: string, items: { product_id: string; quantity: number; notes?: string }[], opts: { guest?: string; key?: string; note?: string } = {}) {
  return admin.rpc("customer_place_order", {
    p_qr_token: qr,
    p_guest_id: opts.guest ?? guestId(),
    p_idempotency_key: opts.key ?? idemKey(),
    p_items: items,
    p_note: opts.note ?? null,
  });
}
