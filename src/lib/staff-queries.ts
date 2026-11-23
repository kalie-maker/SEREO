"use client";

import { getBrowserSupabase } from "@/lib/supabase/client";
import type { StaffOrder } from "@/lib/domain/types";

export const ORDER_SELECT =
  "id, order_number, status, source, table_id, table_session_id, customer_note, total_cents, item_count, cancel_reason, is_demo, created_at, accepted_at, preparing_at, ready_at, delivered_at, tables(label), order_items(id, product_name, quantity, notes, unit_price_cents)";

export async function fetchOrders(restaurantId: string, opts: { statuses?: string[]; sinceHours?: number }) {
  const supabase = getBrowserSupabase();
  let q = supabase.from("orders").select(ORDER_SELECT).eq("restaurant_id", restaurantId).order("created_at", { ascending: true });
  if (opts.statuses) q = q.in("status", opts.statuses);
  if (opts.sinceHours) q = q.gte("created_at", new Date(Date.now() - opts.sinceHours * 3600_000).toISOString());
  const { data, error } = await q.limit(500);
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as StaffOrder[];
}

export interface WaiterData {
  tables: { id: string; label: string; number: number | null; active: boolean; sort_order: number }[];
  sessions: { id: string; table_id: string; opened_at: string; bill_requested_at: string | null }[];
  orders: StaffOrder[];
  requests: { id: string; table_id: string; table_session_id: string; type: "CALL_WAITER" | "BILL"; created_at: string }[];
  payments: { id: string; table_session_id: string; amount_cents: number; method: string; created_at: string }[];
}

export async function fetchWaiterData(restaurantId: string): Promise<WaiterData> {
  const supabase = getBrowserSupabase();
  const [tables, sessions, requests] = await Promise.all([
    supabase.from("tables").select("id, label, number, active, sort_order").eq("restaurant_id", restaurantId).order("sort_order").order("label"),
    supabase.from("table_sessions").select("id, table_id, opened_at, bill_requested_at").eq("restaurant_id", restaurantId).eq("status", "OPEN"),
    supabase.from("service_requests").select("id, table_id, table_session_id, type, created_at").eq("restaurant_id", restaurantId).eq("status", "OPEN").order("created_at"),
  ]);
  for (const r of [tables, sessions, requests]) if (r.error) throw new Error(r.error.message);
  const sessionIds = (sessions.data ?? []).map((s) => s.id);

  const supabase2 = getBrowserSupabase();
  const [orders, payments] = await Promise.all([
    sessionIds.length
      ? supabase2.from("orders").select(ORDER_SELECT).in("table_session_id", sessionIds).order("created_at", { ascending: true })
      : Promise.resolve({ data: [], error: null }),
    sessionIds.length
      ? supabase2.from("payments").select("id, table_session_id, amount_cents, method, created_at").in("table_session_id", sessionIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (orders.error) throw new Error(orders.error.message);
  if (payments.error) throw new Error(payments.error.message);

  return {
    tables: tables.data ?? [],
    sessions: sessions.data ?? [],
    orders: (orders.data ?? []) as unknown as StaffOrder[],
    requests: (requests.data ?? []) as WaiterData["requests"],
    payments: payments.data ?? [],
  };
}

export function sessionTotals(orders: StaffOrder[], payments: { amount_cents: number }[]) {
  const billed = orders.filter((o) => ["ACCEPTED", "PREPARING", "READY", "DELIVERED"].includes(o.status)).reduce((s, o) => s + o.total_cents, 0);
  const paid = payments.reduce((s, p) => s + p.amount_cents, 0);
  return { billed, paid, due: Math.max(0, billed - paid) };
}

export async function fetchMenuForStaff(restaurantId: string) {
  const supabase = getBrowserSupabase();
  const { data, error } = await supabase
    .from("categories")
    .select("id, name, sort_order, products(id, name, price_cents, available, active, sort_order)")
    .eq("restaurant_id", restaurantId)
    .eq("active", true)
    .order("sort_order");
  if (error) throw new Error(error.message);
  return (data ?? []) as { id: string; name: string; products: { id: string; name: string; price_cents: number; available: boolean; active: boolean; sort_order: number }[] }[];
}
