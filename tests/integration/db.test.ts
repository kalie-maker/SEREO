import { describe, it, expect, beforeAll } from "vitest";
import { admin, anon, createTestRestaurant, guestId, idemKey, placeOrder, type TestRestaurant } from "./helpers";

let A: TestRestaurant;
let B: TestRestaurant;

beforeAll(async () => {
  A = await createTestRestaurant("a");
  B = await createTestRestaurant("b");
});

const p = (r: TestRestaurant, name: string) => r.products.find((x) => x.name === name)!;

describe("Aislamiento entre restaurantes (RLS)", () => {
  it("un owner no ve datos de otro restaurante", async () => {
    const orderB = await placeOrder(B.tables[0].qr_token, [{ product_id: p(B, "Agua").id, quantity: 1 }]);
    expect(orderB.error).toBeNull();

    for (const table of ["restaurants", "tables", "products", "categories", "orders", "order_items", "table_sessions", "restaurant_members"]) {
      const col = table === "restaurants" ? "id" : "restaurant_id";
      const { data, error } = await A.owner.from(table).select("*").eq(col, B.id);
      expect(error, table).toBeNull();
      expect(data, table).toEqual([]);
    }
  });

  it("no puede modificar ni borrar productos de otro restaurante cambiando el id", async () => {
    const target = p(B, "Agua");
    const upd = await A.owner.from("products").update({ price_cents: 1 }).eq("id", target.id).select();
    expect(upd.data).toEqual([]);
    const del = await A.owner.from("products").delete().eq("id", target.id).select();
    expect(del.data).toEqual([]);
    const { data } = await admin.from("products").select("price_cents").eq("id", target.id).single();
    expect(data!.price_cents).toBe(200);
  });

  it("no puede insertar productos en otro restaurante ni con categoría ajena", async () => {
    const r1 = await A.owner.from("products").insert({ restaurant_id: B.id, category_id: B.categoryId, name: "X", price_cents: 1 });
    expect(r1.error).not.toBeNull();
    const r2 = await A.owner.from("products").insert({ restaurant_id: A.id, category_id: B.categoryId, name: "X", price_cents: 1 });
    expect(r2.error).not.toBeNull();
  });

  it("no puede operar pedidos de otro restaurante vía RPC", async () => {
    const o = await placeOrder(B.tables[1].qr_token, [{ product_id: p(B, "Agua").id, quantity: 1 }]);
    const res = await A.waiter.rpc("staff_transition_order", { p_order_id: o.data.order_id, p_to: "ACCEPTED" });
    expect(res.error?.message).toBe("ORDER_NOT_FOUND");
    const stats = await A.owner.rpc("owner_stats", { p_restaurant_id: B.id, p_from: "2000-01-01", p_to: "2100-01-01" });
    expect(stats.error?.message).toBe("FORBIDDEN");
  });

  it("anon no puede leer tablas ni invocar funciones de cliente directamente", async () => {
    const c = anon();
    const r = await c.from("orders").select("*");
    expect(r.error).not.toBeNull();
    const r2 = await c.rpc("customer_get_menu", { p_qr_token: A.tables[0].qr_token });
    expect(r2.error).not.toBeNull();
    const r3 = await c.rpc("customer_place_order", {
      p_qr_token: A.tables[0].qr_token, p_guest_id: guestId(), p_idempotency_key: idemKey(),
      p_items: [{ product_id: p(A, "Agua").id, quantity: 1 }], p_note: null,
    });
    expect(r3.error).not.toBeNull();
  });

  it("un usuario sin membresía no ve nada", async () => {
    const { data } = await A.outsider.from("orders").select("*");
    expect(data).toEqual([]);
  });
});

describe("Permisos por rol", () => {
  it("camarero y cocina no pueden editar la carta ni las mesas", async () => {
    for (const c of [A.waiter, A.kitchen]) {
      const u = await c.from("products").update({ price_cents: 1 }).eq("restaurant_id", A.id).select();
      expect(u.data).toEqual([]);
      const t = await c.from("tables").insert({ restaurant_id: A.id, label: "Hack" });
      expect(t.error).not.toBeNull();
      const tok = await c.rpc("owner_regenerate_table_token", { p_table_id: A.tables[0].id });
      expect(tok.error?.message).toBe("TABLE_NOT_FOUND");
    }
  });

  it("cocina no puede aceptar pedidos ni ver cobros; camarero no puede marcar en preparación", async () => {
    const o = await placeOrder(A.tables[0].qr_token, [{ product_id: p(A, "Agua").id, quantity: 1 }]);
    const k = await A.kitchen.rpc("staff_transition_order", { p_order_id: o.data.order_id, p_to: "ACCEPTED" });
    expect(k.error?.message).toBe("INVALID_TRANSITION");
    const w = await A.waiter.rpc("staff_transition_order", { p_order_id: o.data.order_id, p_to: "ACCEPTED" });
    expect(w.error).toBeNull();
    const w2 = await A.waiter.rpc("staff_transition_order", { p_order_id: o.data.order_id, p_to: "PREPARING" });
    expect(w2.error?.message).toBe("INVALID_TRANSITION");
    const pay = await A.kitchen.from("payments").select("*");
    expect(pay.data).toEqual([]);
    const kp = await A.kitchen.rpc("staff_register_payment", { p_session_id: o.data.table_session_id ?? "00000000-0000-0000-0000-000000000000", p_amount_cents: 100, p_method: "CASH" });
    expect(kp.error).not.toBeNull();
  });

  it("solo el owner ve la auditoría y solo el superadmin cambia el estado del restaurante", async () => {
    const w = await A.waiter.from("audit_logs").select("*");
    expect(w.data).toEqual([]);
    const o = await A.owner.from("audit_logs").select("*").eq("restaurant_id", A.id);
    expect(o.data!.length).toBeGreaterThan(0);
    const s = await A.owner.rpc("superadmin_set_restaurant_status", { p_restaurant_id: A.id, p_status: "SUSPENDED" });
    expect(s.error?.message).toBe("FORBIDDEN");
  });

  it("el owner no puede auto-asignarse cambios fuera de su restaurante ni quedarse sin propietarios", async () => {
    const { data: me } = await A.owner.from("restaurant_members").select("id").eq("restaurant_id", A.id).eq("role", "OWNER").single();
    const r = await A.owner.rpc("owner_update_member", { p_member_id: me!.id, p_role: "WAITER", p_active: true });
    expect(r.error?.message).toBe("LAST_OWNER");
  });
});

describe("Cálculo de precios y creación de pedidos", () => {
  it("calcula el total en servidor e ignora precios enviados por el cliente", async () => {
    const r = await placeOrder(A.tables[1].qr_token, [
      { product_id: p(A, "Cerveza").id, quantity: 2, price_cents: 1 } as never,
      { product_id: p(A, "Hamburguesa").id, quantity: 1, notes: "Sin cebolla" },
    ]);
    expect(r.error).toBeNull();
    expect(r.data.total_cents).toBe(2 * 250 + 1450);
    const items = await admin.from("order_items").select("product_name, unit_price_cents, quantity, line_total_cents, notes").eq("order_id", r.data.order_id);
    expect(items.data).toHaveLength(2);
    const burger = items.data!.find((i) => i.product_name === "Hamburguesa")!;
    expect(burger.unit_price_cents).toBe(1450);
    expect(burger.notes).toBe("Sin cebolla");
  });

  it("guarda snapshots: cambiar el precio después no altera el pedido", async () => {
    const r = await placeOrder(A.tables[1].qr_token, [{ product_id: p(A, "Agua").id, quantity: 3 }]);
    await A.owner.from("products").update({ price_cents: 999, name: "Agua premium" }).eq("id", p(A, "Agua").id);
    const items = await admin.from("order_items").select("product_name, unit_price_cents").eq("order_id", r.data.order_id).single();
    expect(items.data).toEqual({ product_name: "Agua", unit_price_cents: 200 });
    await A.owner.from("products").update({ price_cents: 200, name: "Agua" }).eq("id", p(A, "Agua").id);
  });

  it("rechaza cantidades inválidas, pedidos vacíos y productos de otro restaurante", async () => {
    const qr = A.tables[0].qr_token;
    expect((await placeOrder(qr, [])).error?.message).toBe("EMPTY_ORDER");
    expect((await placeOrder(qr, [{ product_id: p(A, "Agua").id, quantity: 0 }])).error?.message).toBe("INVALID_QUANTITY");
    expect((await placeOrder(qr, [{ product_id: p(A, "Agua").id, quantity: 21 }])).error?.message).toBe("INVALID_QUANTITY");
    expect((await placeOrder(qr, [{ product_id: p(B, "Agua").id, quantity: 1 }])).error?.message).toBe("PRODUCT_NOT_FOUND");
    expect((await placeOrder(qr, [{ product_id: "no-es-uuid", quantity: 1 }])).error?.message).toBe("PRODUCT_NOT_FOUND");
  });

  it("el pedido del cliente queda PENDING y el manual del camarero ACCEPTED", async () => {
    const c = await placeOrder(A.tables[0].qr_token, [{ product_id: p(A, "Agua").id, quantity: 1 }]);
    expect(c.data.status).toBe("PENDING");
    const s = await A.waiter.rpc("staff_create_order", {
      p_table_id: A.tables[0].id, p_items: [{ product_id: p(A, "Agua").id, quantity: 1 }], p_idempotency_key: idemKey(),
    });
    expect(s.error).toBeNull();
    expect(s.data.status).toBe("ACCEPTED");
    const k = await A.kitchen.rpc("staff_create_order", {
      p_table_id: A.tables[0].id, p_items: [{ product_id: p(A, "Agua").id, quantity: 1 }], p_idempotency_key: idemKey(),
    });
    expect(k.error?.message).toBe("TABLE_NOT_FOUND");
  });
});

describe("Productos agotados", () => {
  it("no permite pedir un producto agotado u oculto y lo marca en la carta", async () => {
    const prod = p(B, "Cerveza");
    await B.owner.from("products").update({ available: false }).eq("id", prod.id);
    const r = await placeOrder(B.tables[0].qr_token, [{ product_id: prod.id, quantity: 1 }]);
    expect(r.error?.message).toBe("PRODUCT_UNAVAILABLE");
    expect(r.error?.details).toContain("Cerveza");

    const menu = await admin.rpc("customer_get_menu", { p_qr_token: B.tables[0].qr_token });
    const listed = menu.data.categories.flatMap((c: { products: { id: string; available: boolean }[] }) => c.products).find((x: { id: string }) => x.id === prod.id);
    expect(listed.available).toBe(false);

    await B.owner.from("products").update({ available: true, active: false }).eq("id", prod.id);
    const r2 = await placeOrder(B.tables[0].qr_token, [{ product_id: prod.id, quantity: 1 }]);
    expect(r2.error?.message).toBe("PRODUCT_UNAVAILABLE");
    await B.owner.from("products").update({ active: true }).eq("id", prod.id);
  });
});

describe("Prevención de duplicados y abuso", () => {
  it("la misma clave de idempotencia devuelve el mismo pedido (también en paralelo)", async () => {
    const key = idemKey();
    const guest = guestId();
    const items = [{ product_id: p(B, "Agua").id, quantity: 1 }];
    const [r1, r2, r3] = await Promise.all([
      placeOrder(B.tables[1].qr_token, items, { key, guest }),
      placeOrder(B.tables[1].qr_token, items, { key, guest }),
      placeOrder(B.tables[1].qr_token, items, { key, guest }),
    ]);
    const ids = new Set([r1.data.order_id, r2.data.order_id, r3.data.order_id]);
    expect(ids.size).toBe(1);
    const { count } = await admin.from("orders").select("*", { count: "exact", head: true }).eq("idempotency_key", key);
    expect(count).toBe(1);
  });

  it("limita la frecuencia de pedidos por dispositivo", async () => {
    const R = await createTestRestaurant("rl");
    await R.owner.from("restaurant_settings").update({ max_pending_orders_per_session: 50 }).eq("restaurant_id", R.id);
    const guest = guestId();
    const items = [{ product_id: R.products[0].id, quantity: 1 }];
    for (let i = 0; i < 3; i++) expect((await placeOrder(R.tables[0].qr_token, items, { guest })).error).toBeNull();
    const r = await placeOrder(R.tables[0].qr_token, items, { guest });
    expect(r.error?.message).toBe("RATE_LIMITED");
  });

  it("limita los pedidos sin confirmar por mesa", async () => {
    const R = await createTestRestaurant("pd");
    await R.owner.from("restaurant_settings").update({ max_pending_orders_per_session: 2 }).eq("restaurant_id", R.id);
    const items = [{ product_id: R.products[0].id, quantity: 1 }];
    expect((await placeOrder(R.tables[0].qr_token, items)).error).toBeNull();
    expect((await placeOrder(R.tables[0].qr_token, items)).error).toBeNull();
    expect((await placeOrder(R.tables[0].qr_token, items)).error?.message).toBe("TOO_MANY_PENDING");
  });

  it("las solicitudes de servicio abiertas no se duplican", async () => {
    const qr = B.tables[0].qr_token;
    const r1 = await admin.rpc("customer_request_service", { p_qr_token: qr, p_guest_id: guestId(), p_type: "CALL_WAITER" });
    const r2 = await admin.rpc("customer_request_service", { p_qr_token: qr, p_guest_id: guestId(), p_type: "CALL_WAITER" });
    expect(r1.error).toBeNull();
    expect(r2.data.duplicate).toBe(true);
    expect(r2.data.request_id).toBe(r1.data.request_id);
  });
});

describe("Transiciones de estado", () => {
  it("sigue el flujo completo y bloquea saltos inválidos", async () => {
    const o = await placeOrder(A.tables[1].qr_token, [{ product_id: p(A, "Agua").id, quantity: 1 }]);
    const id = o.data.order_id;
    const t = (c: typeof A.owner, to: string, reason?: string) => c.rpc("staff_transition_order", { p_order_id: id, p_to: to, p_reason: reason ?? null });

    expect((await t(A.waiter, "DELIVERED")).error?.message).toBe("INVALID_TRANSITION");
    expect((await t(A.kitchen, "READY")).error?.message).toBe("INVALID_TRANSITION");
    expect((await t(A.waiter, "ACCEPTED")).error).toBeNull();
    expect((await t(A.waiter, "ACCEPTED")).error?.message).toBe("INVALID_TRANSITION");
    expect((await t(A.kitchen, "PREPARING")).error).toBeNull();
    expect((await t(A.kitchen, "READY")).error).toBeNull();
    expect((await t(A.kitchen, "DELIVERED")).error?.message).toBe("INVALID_TRANSITION");
    expect((await t(A.waiter, "DELIVERED")).error).toBeNull();
    expect((await t(A.owner, "CANCELLED", "tarde")).error?.message).toBe("INVALID_TRANSITION");

    const events = await A.owner.from("order_events").select("from_status, to_status, actor_role").eq("order_id", id).order("id");
    expect(events.data!.map((e) => e.to_status)).toEqual(["PENDING", "ACCEPTED", "PREPARING", "READY", "DELIVERED"]);
    const { data: order } = await A.owner.from("orders").select("accepted_at, preparing_at, ready_at, delivered_at").eq("id", id).single();
    expect(Object.values(order!).every(Boolean)).toBe(true);
  });

  it("rechazar exige motivo y lo guarda", async () => {
    const o = await placeOrder(A.tables[1].qr_token, [{ product_id: p(A, "Agua").id, quantity: 1 }]);
    const r1 = await A.waiter.rpc("staff_transition_order", { p_order_id: o.data.order_id, p_to: "CANCELLED", p_reason: "" });
    expect(r1.error?.message).toBe("REASON_REQUIRED");
    const r2 = await A.waiter.rpc("staff_transition_order", { p_order_id: o.data.order_id, p_to: "CANCELLED", p_reason: "Producto agotado en cocina" });
    expect(r2.error).toBeNull();
    const { data } = await A.owner.from("orders").select("status, cancel_reason").eq("id", o.data.order_id).single();
    expect(data).toEqual({ status: "CANCELLED", cancel_reason: "Producto agotado en cocina" });
  });
});

describe("Cuenta y cierre de mesa", () => {
  it("distingue solicitado, cobrado y pendiente, y solo cierra con todo cobrado y entregado", async () => {
    const R = await createTestRestaurant("bill");
    const qr = R.tables[0].qr_token;
    const o = await placeOrder(qr, [{ product_id: R.products[2].id, quantity: 2 }]); // 2 x 14,50
    const sid = o.data.table_session_id;

    // Pedido pendiente: aún no cuenta como solicitado
    let totals = (await R.waiter.rpc("staff_session_totals", { p_session_id: sid })).data;
    expect(totals).toMatchObject({ billed_cents: 0, paid_cents: 0, due_cents: 0, pending_orders: 1 });
    expect((await admin.rpc("customer_request_service", { p_qr_token: qr, p_guest_id: guestId(), p_type: "BILL" })).error?.message).toBe("NOTHING_TO_BILL");

    for (const [c, to] of [[R.waiter, "ACCEPTED"], [R.kitchen, "PREPARING"], [R.kitchen, "READY"]] as const) {
      expect((await c.rpc("staff_transition_order", { p_order_id: o.data.order_id, p_to: to })).error).toBeNull();
    }
    expect((await R.waiter.rpc("staff_close_session", { p_session_id: sid })).error?.message).toBe("SESSION_HAS_OPEN_ORDERS");
    expect((await R.waiter.rpc("staff_transition_order", { p_order_id: o.data.order_id, p_to: "DELIVERED" })).error).toBeNull();

    const bill = await admin.rpc("customer_request_service", { p_qr_token: qr, p_guest_id: guestId(), p_type: "BILL" });
    expect(bill.error).toBeNull();

    totals = (await R.waiter.rpc("staff_session_totals", { p_session_id: sid })).data;
    expect(totals).toMatchObject({ billed_cents: 2900, paid_cents: 0, due_cents: 2900 });

    expect((await R.waiter.rpc("staff_close_session", { p_session_id: sid })).error?.message).toBe("SESSION_HAS_DUE");
    expect((await R.waiter.rpc("staff_register_payment", { p_session_id: sid, p_amount_cents: 3000, p_method: "CASH" })).error?.message).toBe("AMOUNT_EXCEEDS_DUE");

    const p1 = await R.waiter.rpc("staff_register_payment", { p_session_id: sid, p_amount_cents: 1000, p_method: "CASH" });
    expect(p1.data).toMatchObject({ billed_cents: 2900, paid_cents: 1000, due_cents: 1900 });
    const p2 = await R.waiter.rpc("staff_register_payment", { p_session_id: sid, p_amount_cents: 1900, p_method: "CARD_EXTERNAL" });
    expect(p2.data).toMatchObject({ due_cents: 0 });

    const closed = await R.waiter.rpc("staff_close_session", { p_session_id: sid });
    expect(closed.error).toBeNull();
    const { data: sess } = await R.owner.from("table_sessions").select("status").eq("id", sid).single();
    expect(sess!.status).toBe("CLOSED");
    const { count } = await R.owner.from("service_requests").select("*", { count: "exact", head: true }).eq("table_session_id", sid).eq("status", "OPEN");
    expect(count).toBe(0);

    // Un nuevo pedido abre una sesión nueva
    const o2 = await placeOrder(qr, [{ product_id: R.products[0].id, quantity: 1 }]);
    expect(o2.data.table_session_id).not.toBe(sid);
    // No se puede cobrar en una sesión cerrada
    expect((await R.waiter.rpc("staff_register_payment", { p_session_id: sid, p_amount_cents: 1, p_method: "CASH" })).error?.message).toBe("SESSION_CLOSED");

    const audit = await R.owner.from("audit_logs").select("action").eq("restaurant_id", R.id);
    const actions = audit.data!.map((a) => a.action);
    expect(actions).toEqual(expect.arrayContaining(["payment.recorded", "session.closed"]));
  });
});

describe("Validación de QR", () => {
  it("rechaza tokens mal formados, inexistentes, desactivados y rotados", async () => {
    const R = await createTestRestaurant("qr");
    const items = [{ product_id: R.products[0].id, quantity: 1 }];
    expect((await admin.rpc("customer_get_menu", { p_qr_token: "abc" })).error?.message).toBe("QR_INVALID");
    expect((await admin.rpc("customer_get_menu", { p_qr_token: "' or 1=1 --aaaaaaaaaaaaaaaaaaaaaa" })).error?.message).toBe("QR_INVALID");
    expect((await admin.rpc("customer_get_menu", { p_qr_token: "A".repeat(32) })).error?.message).toBe("QR_INVALID");

    const ok = await admin.rpc("customer_get_menu", { p_qr_token: R.tables[0].qr_token });
    expect(ok.error).toBeNull();
    expect(ok.data.table.label).toBe("Mesa 1");
    expect(JSON.stringify(ok.data)).not.toContain("qr_token");

    await R.owner.from("tables").update({ active: false }).eq("id", R.tables[0].id);
    expect((await placeOrder(R.tables[0].qr_token, items)).error?.message).toBe("QR_INVALID");
    await R.owner.from("tables").update({ active: true }).eq("id", R.tables[0].id);

    const old = R.tables[0].qr_token;
    const rot = await R.owner.rpc("owner_regenerate_table_token", { p_table_id: R.tables[0].id });
    expect(rot.error).toBeNull();
    expect(rot.data).not.toBe(old);
    expect((await placeOrder(old, items)).error?.message).toBe("QR_INVALID");
    expect((await placeOrder(rot.data, items)).error).toBeNull();
  });

  it("el owner no puede fijar un token arbitrario", async () => {
    const R = await createTestRestaurant("qr2");
    const r = await R.owner.from("tables").update({ qr_token: "a".repeat(32) }).eq("id", R.tables[0].id);
    expect(r.error).not.toBeNull();
  });

  it("un restaurante suspendido no acepta pedidos", async () => {
    const R = await createTestRestaurant("sus");
    await admin.from("restaurants").update({ status: "SUSPENDED" }).eq("id", R.id);
    expect((await placeOrder(R.tables[0].qr_token, [{ product_id: R.products[0].id, quantity: 1 }])).error?.message).toBe("QR_INVALID");
  });
});

describe("Estadísticas", () => {
  it("solo cuentan pedidos aceptados o posteriores y no cruzan restaurantes", async () => {
    const R = await createTestRestaurant("st");
    const burger = R.products.find((x) => x.name === "Hamburguesa")!;
    await placeOrder(R.tables[0].qr_token, [{ product_id: burger.id, quantity: 5 }]); // queda PENDING
    const ok = await R.waiter.rpc("staff_create_order", { p_table_id: R.tables[1].id, p_items: [{ product_id: burger.id, quantity: 1 }], p_idempotency_key: idemKey() });
    expect(ok.error).toBeNull();
    const { data } = await R.owner.rpc("owner_stats", { p_restaurant_id: R.id, p_from: "2000-01-01", p_to: "2100-01-01" });
    expect(data.billed_cents).toBe(1450);
    expect(data.top_products).toEqual([{ name: "Hamburguesa", quantity: 1, revenue_cents: 1450 }]);
    expect(data.orders_total).toBe(2);
  });
});
