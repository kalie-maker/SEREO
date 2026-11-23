"use client";

import { useCallback } from "react";
import { toast } from "sonner";
import type { MemberRole, StaffOrder } from "@/lib/domain/types";
import { fetchOrders } from "@/lib/staff-queries";
import { useLiveData, type LiveEvent } from "@/hooks/use-live-data";
import { useSoundAlert } from "@/hooks/use-sound";
import { useNow } from "@/hooks/use-now";
import { OrderCard } from "./order-card";
import { LiveIndicator, SoundToggle } from "./live-indicator";

const COLUMNS: { status: StaffOrder["status"]; title: string; empty: string }[] = [
  { status: "ACCEPTED", title: "Por preparar", empty: "Sin comandas en cola" },
  { status: "PREPARING", title: "En preparación", empty: "Nada en preparación" },
  { status: "READY", title: "Listos para servir", empty: "Nada esperando a sala" },
];

export function KitchenBoard({ restaurantId, role }: { restaurantId: string; role: MemberRole }) {
  const now = useNow(10_000);
  const sound = useSoundAlert("tf_sound_kitchen");

  const onEvent = useCallback(
    (e: LiveEvent) => {
      const row = e.new as Record<string, unknown>;
      const old = e.old as Record<string, unknown>;
      if (e.table === "orders" && row.status === "ACCEPTED" && (e.eventType === "INSERT" || old?.status !== "ACCEPTED")) {
        sound.play();
        toast("Nueva comanda", { description: `Pedido #${row.order_number}` });
      }
    },
    [sound],
  );

  const { data, connected, reload, error } = useLiveData(
    restaurantId,
    ["orders"],
    () => fetchOrders(restaurantId, { statuses: ["ACCEPTED", "PREPARING", "READY"], sinceHours: 24 }),
    onEvent,
  );

  return (
    <div className="mx-auto max-w-[1600px] px-4 py-4">
      <div className="mb-4 flex items-center gap-3">
        <h1 className="text-sm font-semibold">Cocina</h1>
        <LiveIndicator connected={connected} />
        <div className="ml-auto"><SoundToggle enabled={sound.enabled} onToggle={sound.toggle} /></div>
      </div>
      {!data ? (
        <p className="p-8 text-center text-sm text-muted-foreground">{error ? `Error: ${error}` : "Cargando…"}</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-3">
          {COLUMNS.map((col) => {
            const orders = data.filter((o) => o.status === col.status);
            return (
              <section key={col.status} className="min-w-0" data-testid={`kds-${col.status}`}>
                <h2 className="mb-2 flex items-baseline gap-1.5 text-sm font-semibold">
                  {col.title}
                  <span className="tabular font-normal text-muted-foreground">· {orders.length}</span>
                </h2>
                <div className="space-y-3">
                  {orders.length === 0 ? (
                    <p className="rounded-xl border border-dashed px-4 py-8 text-center text-[13px] text-muted-foreground">{col.empty}</p>
                  ) : (
                    orders.map((o) => <OrderCard key={o.id} order={o} role={role} now={now} variant="kitchen" showPrices={false} onChanged={reload} />)
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
