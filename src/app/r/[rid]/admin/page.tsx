import Link from "next/link";
import type { Metadata } from "next";
import { getServerSupabase } from "@/lib/supabase/server";
import { cn, formatMoney } from "@/lib/utils";
import { PageHeader } from "@/components/admin/page-header";
import { Card } from "@/components/ui/card";

export const metadata: Metadata = { title: "Resumen" };

const RANGES = { today: "Hoy", "7d": "7 días", "30d": "30 días" } as const;
type Range = keyof typeof RANGES;

function rangeStart(r: Range): Date {
  const madridNow = new Date(new Date().toLocaleString("en-US", { timeZone: "Europe/Madrid" }));
  const offset = Date.now() - madridNow.getTime();
  const start = new Date(madridNow);
  start.setHours(0, 0, 0, 0);
  if (r === "7d") start.setDate(start.getDate() - 6);
  if (r === "30d") start.setDate(start.getDate() - 29);
  return new Date(start.getTime() + offset);
}

function statsWindow(r: Range) {
  return { from: rangeStart(r).toISOString(), to: new Date(Date.now() + 60_000).toISOString() };
}

interface Stats {
  orders_total: number;
  orders_delivered: number;
  orders_cancelled: number;
  billed_cents: number;
  collected_cents: number;
  avg_ticket_cents: number;
  top_products: { name: string; quantity: number; revenue_cents: number }[];
  by_day: { day: string; orders: number; billed_cents: number }[];
}

export default async function AdminHome({ params, searchParams }: { params: Promise<{ rid: string }>; searchParams: Promise<{ range?: string; demo?: string }> }) {
  const { rid } = await params;
  const sp = await searchParams;
  const range: Range = sp.range && sp.range in RANGES ? (sp.range as Range) : "today";
  const includeDemo = sp.demo === "1";
  const supabase = await getServerSupabase();
  const { data, error } = await supabase.rpc("owner_stats", {
    p_restaurant_id: rid,
    p_from: statsWindow(range).from,
    p_to: statsWindow(range).to,
    p_include_demo: includeDemo,
  });
  const s = data as Stats | null;
  const maxQty = Math.max(1, ...(s?.top_products.map((p) => p.quantity) ?? [1]));
  const maxDay = Math.max(1, ...(s?.by_day.map((d) => d.billed_cents) ?? [1]));
  const q = (r: Range, d = includeDemo) => `?range=${r}${d ? "&demo=1" : ""}`;

  return (
    <>
      <PageHeader
        title="Resumen"
        description="Ventas registradas en TableFlow. No sustituye a tu sistema de facturación."
        actions={
          <div className="flex items-center gap-2">
            <div className="flex rounded-lg bg-muted p-0.5 text-[13px] font-medium">
              {(Object.keys(RANGES) as Range[]).map((r) => (
                <Link key={r} href={q(r)} className={cn("rounded-md px-3 py-1", r === range ? "bg-card shadow-xs" : "text-muted-foreground")}>{RANGES[r]}</Link>
              ))}
            </div>
            <Link href={q(range, !includeDemo)} className={cn("rounded-lg border px-3 py-1.5 text-[13px]", includeDemo && "border-zinc-900 bg-zinc-900 text-white")}>
              {includeDemo ? "Incluye datos de prueba" : "Sin datos de prueba"}
            </Link>
          </div>
        }
      />
      {error || !s ? (
        <p className="text-sm text-rose-700">No se pudieron cargar las estadísticas.</p>
      ) : (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Kpi label="Importe solicitado" value={formatMoney(s.billed_cents)} hint="Pedidos aceptados o posteriores" />
            <Kpi label="Cobros registrados" value={formatMoney(s.collected_cents)} hint="Confirmados por el personal" />
            <Kpi label="Pedidos" value={String(s.orders_total)} hint={`${s.orders_delivered} entregados · ${s.orders_cancelled} cancelados`} />
            <Kpi label="Ticket medio" value={formatMoney(s.avg_ticket_cents)} hint="Pedidos entregados" />
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <Card className="p-5">
              <h2 className="text-sm font-semibold">Productos más pedidos</h2>
              {s.top_products.length === 0 ? (
                <p className="mt-4 text-sm text-muted-foreground">Sin datos en este periodo.</p>
              ) : (
                <ul className="mt-4 space-y-3">
                  {s.top_products.map((p) => (
                    <li key={p.name}>
                      <div className="flex justify-between text-sm">
                        <span className="truncate">{p.name}</span>
                        <span className="tabular shrink-0 text-muted-foreground">{p.quantity} uds. · {formatMoney(p.revenue_cents)}</span>
                      </div>
                      <div className="mt-1 h-1.5 rounded-full bg-muted">
                        <div className="h-1.5 rounded-full bg-zinc-900" style={{ width: `${(p.quantity / maxQty) * 100}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            <Card className="p-5">
              <h2 className="text-sm font-semibold">Importe solicitado por día</h2>
              {s.by_day.length === 0 ? (
                <p className="mt-4 text-sm text-muted-foreground">Sin datos en este periodo.</p>
              ) : (
                <ul className="mt-4 space-y-2">
                  {s.by_day.map((d) => (
                    <li key={d.day} className="grid grid-cols-[72px_1fr_auto] items-center gap-3 text-sm">
                      <span className="tabular text-muted-foreground">{d.day.slice(5).split("-").reverse().join("/")}</span>
                      <div className="h-1.5 rounded-full bg-muted"><div className="h-1.5 rounded-full bg-zinc-900" style={{ width: `${(d.billed_cents / maxDay) * 100}%` }} /></div>
                      <span className="tabular">{formatMoney(d.billed_cents)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>
        </div>
      )}
    </>
  );
}

function Kpi({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <Card className="p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="tabular mt-1 text-2xl font-semibold tracking-tight">{value}</p>
      <p className="mt-1 text-[11px] text-muted-foreground">{hint}</p>
    </Card>
  );
}
