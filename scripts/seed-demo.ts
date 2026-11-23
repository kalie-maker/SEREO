/**
 * Crea (o recrea) el restaurante TABLEFLOW DEMO con datos de prueba.
 *
 *   npm run seed:demo
 *
 * Requiere SUPABASE_SERVICE_ROLE_KEY, NEXT_PUBLIC_SUPABASE_URL,
 * NEXT_PUBLIC_SUPABASE_ANON_KEY y DEMO_PASSWORD en .env.local.
 * Los pedidos de ejemplo se generan con las funciones reales y se marcan is_demo.
 */
import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";

config({ path: ".env.local" });

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const SERVICE = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const PASSWORD = process.env.DEMO_PASSWORD!;
const APP_URL = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

if (!URL || !ANON || !SERVICE || !PASSWORD) {
  console.error("Faltan variables: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, DEMO_PASSWORD");
  process.exit(1);
}
if (PASSWORD.length < 10) {
  console.error("DEMO_PASSWORD debe tener al menos 10 caracteres");
  process.exit(1);
}

const admin = createClient(URL, SERVICE, { auth: { persistSession: false, autoRefreshToken: false } });

export const DEMO_SLUG = "tableflow-demo";
export const DEMO_USERS = {
  owner: { email: "owner@tableflow.demo", role: "OWNER", name: "Laura (Propietaria)" },
  waiter: { email: "waiter@tableflow.demo", role: "WAITER", name: "Marcos (Sala)" },
  kitchen: { email: "kitchen@tableflow.demo", role: "KITCHEN", name: "Ana (Cocina)" },
} as const;
const SUPERADMIN_EMAIL = "superadmin@tableflow.demo";

type P = [name: string, desc: string, price: number, allergens: string[]];
const MENU: { name: string; desc: string; products: P[] }[] = [
  {
    name: "Bebidas", desc: "Refrescos, aguas y cafés",
    products: [
      ["Agua mineral 50 cl", "Natural o con gas", 200, []],
      ["Refresco de cola", "Lata 33 cl", 280, []],
      ["Zumo de naranja natural", "Recién exprimido", 380, []],
      ["Café con leche", "Leche entera, desnatada o de avena", 180, ["milk"]],
      ["Caña de cerveza", "Cerveza de barril 20 cl", 250, ["gluten"]],
    ],
  },
  {
    name: "Entrantes", desc: "Para compartir",
    products: [
      ["Croquetas de jamón (6 uds.)", "Bechamel cremosa y jamón ibérico", 950, ["gluten", "milk", "eggs"]],
      ["Patatas bravas", "Salsa brava casera y alioli", 650, ["eggs"]],
      ["Ensaladilla rusa", "Con ventresca de atún", 750, ["eggs", "fish"]],
      ["Pimientos de Padrón", "Con sal en escamas", 700, []],
      ["Hummus con crudités", "Garbanzo, tahini y verduras", 800, ["sesame"]],
    ],
  },
  {
    name: "Principales", desc: "Platos de cocina",
    products: [
      ["Hamburguesa de ternera", "Pan brioche, cheddar y patatas", 1450, ["gluten", "milk", "eggs", "mustard", "sesame"]],
      ["Pollo al curry", "Con arroz basmati", 1350, ["milk", "celery"]],
      ["Lubina a la plancha", "Con verduras de temporada", 1850, ["fish"]],
      ["Risotto de setas", "Parmesano y aceite de trufa", 1550, ["milk", "sulphites"]],
      ["Ensalada César", "Pollo, parmesano y picatostes", 1150, ["gluten", "milk", "eggs", "fish"]],
    ],
  },
  {
    name: "Postres", desc: "Elaboración propia",
    products: [
      ["Tarta de queso", "Horneada al estilo vasco", 650, ["milk", "eggs", "gluten"]],
      ["Coulant de chocolate", "Con helado de vainilla", 700, ["milk", "eggs", "gluten"]],
      ["Fruta de temporada", "Selección del día", 450, []],
      ["Flan casero", "Con nata", 500, ["milk", "eggs"]],
      ["Helado artesano (2 bolas)", "Vainilla, chocolate o fresa", 550, ["milk"]],
    ],
  },
  {
    name: "Vinos", desc: "Por copa",
    products: [
      ["Copa de Rioja crianza", "D.O.Ca. Rioja", 400, ["sulphites"]],
      ["Copa de Albariño", "D.O. Rías Baixas", 420, ["sulphites"]],
      ["Copa de Verdejo", "D.O. Rueda", 350, ["sulphites"]],
      ["Copa de cava brut", "D.O. Cava", 380, ["sulphites"]],
      ["Vermut de grifo", "Con naranja y aceituna", 300, ["sulphites"]],
    ],
  },
];

async function ensureUser(email: string): Promise<string> {
  const { data: list, error: listErr } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  if (listErr) throw listErr;
  const existing = list.users.find((u) => u.email === email);
  if (existing) {
    await admin.auth.admin.updateUserById(existing.id, { password: PASSWORD, email_confirm: true });
    return existing.id;
  }
  const { data, error } = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  if (error) throw error;
  return data.user.id;
}

async function signIn(email: string): Promise<SupabaseClient> {
  const c = createClient(URL, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw error;
  return c;
}

function check<T>(res: { data: T; error: unknown }, ctx: string): T {
  if (res.error) {
    console.error(`Error en ${ctx}:`, res.error);
    throw new Error(ctx);
  }
  return res.data;
}

export async function seedDemo() {
  // 1. Usuarios
  const ids: Record<string, string> = {};
  for (const [key, u] of Object.entries(DEMO_USERS)) ids[key] = await ensureUser(u.email);
  const superId = await ensureUser(SUPERADMIN_EMAIL);
  check(await admin.from("platform_admins").upsert({ user_id: superId }), "superadmin");

  // 2. Restaurante (se recrea desde cero)
  check(await admin.from("restaurants").delete().eq("slug", DEMO_SLUG), "borrar demo");
  const owner = await signIn(DEMO_USERS.owner.email);
  const restaurantId = check(await owner.rpc("create_restaurant", { p_name: "TABLEFLOW DEMO", p_slug: DEMO_SLUG }), "crear restaurante") as string;
  check(await admin.from("restaurants").update({ is_demo: true }).eq("id", restaurantId), "marcar demo");
  check(await owner.from("restaurant_settings").update({
    primary_color: "#18181b",
    welcome_message: "Restaurante de demostración. Los pedidos no se cobran.",
  }).eq("restaurant_id", restaurantId), "ajustes");
  check(await admin.from("restaurant_members").update({ display_name: DEMO_USERS.owner.name }).eq("restaurant_id", restaurantId).eq("user_id", ids.owner), "nombre owner");

  for (const key of ["waiter", "kitchen"] as const) {
    const u = DEMO_USERS[key];
    check(await admin.from("restaurant_members").insert({
      restaurant_id: restaurantId, user_id: ids[key], role: u.role, email: u.email, display_name: u.name,
    }), `miembro ${key}`);
  }

  // 3. Mesas
  const tables = check(await owner.from("tables").insert(
    Array.from({ length: 10 }, (_, i) => ({ restaurant_id: restaurantId, label: `Mesa ${i + 1}`, number: i + 1, sort_order: i + 1 })),
  ).select("id, label, number, qr_token"), "mesas") as { id: string; label: string; number: number; qr_token: string }[];

  // 4. Carta
  const productIds: Record<string, string> = {};
  for (const [ci, cat] of MENU.entries()) {
    const category = check(await owner.from("categories").insert({
      restaurant_id: restaurantId, name: cat.name, description: cat.desc, sort_order: ci + 1,
    }).select("id").single(), `categoría ${cat.name}`) as { id: string };
    for (const [pi, [name, desc, price, allergens]] of cat.products.entries()) {
      const product = check(await owner.from("products").insert({
        restaurant_id: restaurantId, category_id: category.id, name, description: desc, price_cents: price, sort_order: pi + 1,
      }).select("id").single(), `producto ${name}`) as { id: string };
      productIds[name] = product.id;
      if (allergens.length) {
        check(await owner.from("product_allergens").insert(
          allergens.map((a) => ({ product_id: product.id, restaurant_id: restaurantId, allergen_code: a })),
        ), `alérgenos ${name}`);
      }
    }
  }
  // Un producto agotado para mostrar el estado "no disponible"
  check(await owner.from("products").update({ available: false }).eq("id", productIds["Lubina a la plancha"]), "agotado");

  // 5. Pedidos de demostración (flujo real) en mesas 1 y 2, cobrados y cerrados
  const waiter = await signIn(DEMO_USERS.waiter.email);
  const kitchen = await signIn(DEMO_USERS.kitchen.email);
  const demoOrders: [number, [string, number][]][] = [
    [1, [["Caña de cerveza", 2], ["Patatas bravas", 1], ["Hamburguesa de ternera", 2]]],
    [2, [["Agua mineral 50 cl", 1], ["Risotto de setas", 1], ["Tarta de queso", 1]]],
  ];
  for (const [tableNumber, lines] of demoOrders) {
    const table = tables.find((t) => t.number === tableNumber)!;
    const created = check(await waiter.rpc("staff_create_order", {
      p_table_id: table.id,
      p_items: lines.map(([n, q]) => ({ product_id: productIds[n], quantity: q })),
      p_idempotency_key: `demo-${randomUUID()}`,
      p_note: "Pedido de demostración",
    }), "pedido demo") as { order_id: string; total_cents: number; table_session_id: string };
    check(await kitchen.rpc("staff_transition_order", { p_order_id: created.order_id, p_to: "PREPARING" }), "preparing");
    check(await kitchen.rpc("staff_transition_order", { p_order_id: created.order_id, p_to: "READY" }), "ready");
    check(await waiter.rpc("staff_transition_order", { p_order_id: created.order_id, p_to: "DELIVERED" }), "delivered");
    check(await waiter.rpc("staff_register_payment", {
      p_session_id: created.table_session_id, p_amount_cents: created.total_cents, p_method: "CASH", p_note: "Demo",
    }), "pago demo");
    check(await waiter.rpc("staff_close_session", { p_session_id: created.table_session_id }), "cerrar demo");
    check(await admin.from("orders").update({ is_demo: true }).eq("id", created.order_id), "marcar pedido demo");
  }

  return { restaurantId, tables, productIds };
}

async function main() {
  const { restaurantId, tables } = await seedDemo();
  console.log("\n✔ TABLEFLOW DEMO creado:", restaurantId);
  console.log("\nUsuarios (contraseña = DEMO_PASSWORD):");
  for (const u of Object.values(DEMO_USERS)) console.log(`  ${u.role.padEnd(8)} ${u.email}`);
  console.log(`  SUPERADMIN ${SUPERADMIN_EMAIL}`);
  console.log("\nQR de las mesas:");
  for (const t of tables) console.log(`  ${t.label.padEnd(8)} ${APP_URL}/t/${t.qr_token}`);
}

if (process.argv[1]?.includes("seed-demo")) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
