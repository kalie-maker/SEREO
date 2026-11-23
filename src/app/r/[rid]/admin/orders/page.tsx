import Link from "next/link";
import type { Metadata } from "next";
import { getServerSupabase } from "@/lib/supabase/server";
import { STATUS_LABEL } from "@/lib/domain/order-status";
import type { OrderStatus } from "@/lib/domain/types";
import { cn, formatDateTime, formatMoney } from "@/lib/utils";
import { PageHeader } from "@/components/admin/page-header";
import { StatusBadge } from "@/components/ui/status-badge";
import { Empty } from "@/components/ui/empty";

export const metadata: Metadata = { title: "Pedidos" };

const STATUSES: OrderStatus[] = ["PENDING", "ACCEPTED", "PREPARING", "READY", "DELIVERED", "CANCELLED"];

export default async function OrdersPage({ params, searchParams }: { params: Promise<{ rid: string }>; searchParams: Promise<{ status?: string }> }) {
  const { rid } = await params;
  const { status } = await searchParams;
  const filter = STATUSES.includes(status as OrderStatus) ? (status as OrderStatus) : null;
  const supabase = await getServerSupabase();
  let q = supabase
    .from("orders")
    .select("id, order_number, status, source, total_cents, item_count, created_at, cancel_reason, is_demo, customer_note, tables(label), order_items(product_name, quantity)")
    .eq("restaurant_id", rid)
    .order("created_at", { ascending: false })
    .limit(200);
  if (filter) q = q.eq("status", filter);
  const { data, error } = await q;
  const orders = (data ?? []) as unknown as {
    id: string; order_number: number; status: OrderStatus; source: string; total_cents: number; item_count: number; created_at: string;
    cancel_reason: string | null; is_demo: boolean; customer_note: string | null; tables: { label: string } | null;
    order_items: { product_name: string; quantity: number }[];
  }[];

  return (
    <>
      <PageHeader title="Pedidos" description="Últimos 200 pedidos. Los marcados como DEMO son datos de prueba." />
      <div className="scrollbar-none mb-4 flex gap-1.5 overflow-x-auto">
        <Link href="?" className={cn("shrink-0 rounded-full border px-3 py-1 text-[13px]", !filter && "border-zinc-900 bg-zinc-900 text-white")}>Todos</Link>
        {STATUSES.map((s) => (
          <Link key={s} href={`?status=${s}`} className={cn("shrink-0 rounded-full border px-3 py-1 text-[13px]", filter === s && "border-zinc-900 bg-zinc-900 text-white")}>{STATUS_LABEL[s]}</Link>
        ))}
      </div>
      {error ? (
        <p className="text-sm text-rose-700">No se pudieron cargar los pedidos.</p>
      ) : orders.length === 0 ? (
        <Empty title="No hay pedidos" />
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 font-medium">Pedido</th>
                <th className="px-4 py-2.5 font-medium">Mesa</th>
                <th className="px-4 py-2.5 font-medium">Productos</th>
                <th className="px-4 py-2.5 font-medium">Estado</th>
                <th className="px-4 py-2.5 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {orders.map((o) => (
                <tr key={o.id} className="align-top">
                  <td className="whitespace-nowrap px-4 py-3">
                    <p className="font-medium">#{o.order_number} {o.is_demo && <span className="ml-1 rounded bg-amber-100 px-1 text-[10px] font-semibold text-amber-800">DEMO</span>}</p>
                    <p className="text-xs text-muted-foreground">{formatDateTime(o.created_at)}{o.source === "STAFF" && " · manual"}</p>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">{o.tables?.label}</td>
                  <td className="min-w-56 px-4 py-3 text-[13px] text-zinc-600">
                    {o.order_items.map((i) => `${i.quantity}× ${i.product_name}`).join(", ")}
                    {o.cancel_reason && <p className="text-xs text-rose-700">Motivo: {o.cancel_reason}</p>}
                  </td>
                  <td className="px-4 py-3"><StatusBadge status={o.status} /></td>
                  <td className="tabular whitespace-nowrap px-4 py-3 text-right font-medium">{formatMoney(o.total_cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
