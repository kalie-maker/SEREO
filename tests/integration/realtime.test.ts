import { describe, it, expect, beforeAll, afterAll } from "vitest";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { createTestRestaurant, placeOrder, type TestRestaurant } from "./helpers";

let A: TestRestaurant;
let B: TestRestaurant;
const channels: [SupabaseClient, RealtimeChannel][] = [];

beforeAll(async () => {
  A = await createTestRestaurant("rta");
  B = await createTestRestaurant("rtb");
});

afterAll(async () => {
  for (const [c, ch] of channels) await c.removeChannel(ch);
});

async function subscribe(client: SupabaseClient, restaurantId: string, table: string) {
  const events: Record<string, unknown>[] = [];
  const { data } = await client.auth.getSession();
  client.realtime.setAuth(data.session!.access_token);
  const ch = client
    .channel(`test:${table}:${Math.random()}`)
    .on("postgres_changes", { event: "*", schema: "public", table, filter: `restaurant_id=eq.${restaurantId}` }, (payload) => {
      events.push(payload.new as Record<string, unknown>);
    });
  await new Promise<void>((resolve, reject) => {
    ch.subscribe((status, err) => {
      if (status === "SUBSCRIBED") resolve();
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") reject(err ?? new Error(status));
    });
  });
  channels.push([client, ch]);
  // margen para que el servidor registre la suscripción
  await new Promise((r) => setTimeout(r, 1500));
  return events;
}

async function waitFor(fn: () => boolean, ms = 10_000) {
  const start = Date.now();
  while (Date.now() - start < ms) {
    if (fn()) return true;
    await new Promise((r) => setTimeout(r, 200));
  }
  return false;
}

describe("Actualización en tiempo real", () => {
  it("camarero y cocina reciben nuevos pedidos y cambios de estado; otro restaurante no", async () => {
    const waiterEvents = await subscribe(A.waiter, A.id, "orders");
    const kitchenEvents = await subscribe(A.kitchen, A.id, "orders");
    // Un owner de B intentando escuchar los pedidos de A (filtro manipulado)
    const intruderEvents = await subscribe(B.owner, A.id, "orders");

    const o = await placeOrder(A.tables[0].qr_token, [{ product_id: A.products[0].id, quantity: 1 }]);
    expect(o.error).toBeNull();
    expect(await waitFor(() => waiterEvents.some((e) => e.id === o.data.order_id && e.status === "PENDING"))).toBe(true);

    await A.waiter.rpc("staff_transition_order", { p_order_id: o.data.order_id, p_to: "ACCEPTED" });
    expect(await waitFor(() => kitchenEvents.some((e) => e.id === o.data.order_id && e.status === "ACCEPTED"))).toBe(true);

    await A.kitchen.rpc("staff_transition_order", { p_order_id: o.data.order_id, p_to: "PREPARING" });
    await A.kitchen.rpc("staff_transition_order", { p_order_id: o.data.order_id, p_to: "READY" });
    expect(await waitFor(() => waiterEvents.some((e) => e.id === o.data.order_id && e.status === "READY"))).toBe(true);

    await new Promise((r) => setTimeout(r, 1500));
    expect(intruderEvents).toHaveLength(0);
  });

  it("el camarero recibe solicitudes de atención; cocina no", async () => {
    const { admin, guestId } = await import("./helpers");
    const waiterEvents = await subscribe(A.waiter, A.id, "service_requests");
    const kitchenEvents = await subscribe(A.kitchen, A.id, "service_requests");
    const r = await admin.rpc("customer_request_service", { p_qr_token: A.tables[1].qr_token, p_guest_id: guestId(), p_type: "CALL_WAITER" });
    expect(r.error).toBeNull();
    expect(await waitFor(() => waiterEvents.some((e) => e.id === r.data.request_id))).toBe(true);
    await new Promise((r) => setTimeout(r, 1000));
    expect(kitchenEvents).toHaveLength(0);
  });
});
