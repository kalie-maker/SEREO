"use client";

import { useState } from "react";
import { toast } from "sonner";
import type { MemberRole, OrderStatus, StaffOrder } from "@/lib/domain/types";
import { allowedTargets } from "@/lib/domain/order-status";
import { transitionOrderAction } from "@/app/r/[rid]/actions";
import { cn, formatElapsed, formatMoney, formatTime, minutesSince } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/ui/status-badge";
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/input";

const ACTION_LABEL: Partial<Record<OrderStatus, string>> = {
  ACCEPTED: "Aceptar",
  PREPARING: "Empezar",
  READY: "Marcar listo",
  DELIVERED: "Entregado",
};

const QUICK_REASONS = ["Producto agotado", "Cocina cerrada", "Pedido duplicado", "Mesa no ocupada"];

export function OrderCard({
  order, role, now, variant = "full", onChanged, showPrices = true,
}: {
  order: StaffOrder;
  role: MemberRole;
  now: number;
  variant?: "full" | "kitchen";
  onChanged?: () => void;
  showPrices?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState("");
  const targets = allowedTargets(order.status, role);
  const forward = targets.filter((t) => t !== "CANCELLED");
  const canCancel = targets.includes("CANCELLED");
  const reference = order.status === "PENDING" ? order.created_at : order.accepted_at ?? order.created_at;
  const late = ["ACCEPTED", "PREPARING"].includes(order.status) && minutesSince(reference, now) >= 20;

  async function go(to: OrderStatus, r?: string) {
    setBusy(true);
    const res = await transitionOrderAction({ orderId: order.id, to: to as never, reason: r ?? null });
    setBusy(false);
    if (!res.ok) {
      toast.error(res.error);
      onChanged?.();
      return false;
    }
    onChanged?.();
    return true;
  }

  const big = variant === "kitchen";

  return (
    <article
      className={cn(
        "rounded-xl border bg-card shadow-xs",
        order.status === "PENDING" && "border-amber-300 ring-1 ring-amber-200",
        order.status === "READY" && "border-emerald-300",
        late && "border-rose-300",
      )}
      data-testid={`order-${order.order_number}`}
    >
      <header className="flex items-start justify-between gap-2 border-b px-4 py-3">
        <div>
          <p className={cn("font-semibold tracking-tight", big ? "text-xl" : "text-base")}>{order.tables?.label ?? "Mesa"}</p>
          <p className="text-xs text-muted-foreground">
            #{order.order_number} · {formatTime(order.created_at)}
            {order.source === "STAFF" && " · manual"}
            {order.is_demo && " · DEMO"}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1">
          <StatusBadge status={order.status} />
          <span className={cn("tabular text-xs", late ? "font-semibold text-rose-600" : "text-muted-foreground")}>{formatElapsed(reference, now)}</span>
        </div>
      </header>
      <ul className={cn("space-y-1.5 px-4 py-3", big && "text-[15px]")}>
        {order.order_items.map((i) => (
          <li key={i.id}>
            <div className="flex justify-between gap-2">
              <span><span className="tabular font-semibold">{i.quantity}×</span> {i.product_name}</span>
              {showPrices && !big && <span className="tabular text-muted-foreground">{formatMoney(i.unit_price_cents * i.quantity)}</span>}
            </div>
            {i.notes && <p className="ml-6 rounded bg-amber-50 px-1.5 py-0.5 text-[13px] text-amber-900">{i.notes}</p>}
          </li>
        ))}
      </ul>
      {order.customer_note && (
        <p className="mx-4 mb-3 rounded-lg bg-muted px-3 py-2 text-[13px]"><span className="font-medium">Nota:</span> {order.customer_note}</p>
      )}
      {order.cancel_reason && <p className="mx-4 mb-3 text-[13px] text-rose-700">Motivo: {order.cancel_reason}</p>}
      {(forward.length > 0 || canCancel) && (
        <footer className="flex items-center gap-2 border-t px-4 py-3">
          {showPrices && !big && <span className="tabular mr-auto text-sm font-semibold">{formatMoney(order.total_cents)}</span>}
          {canCancel && (
            <Button variant="ghost" size={big ? "default" : "sm"} className={cn("text-rose-700 hover:bg-rose-50", big && "mr-auto")} disabled={busy} onClick={() => setCancelOpen(true)}>
              {order.status === "PENDING" ? "Rechazar" : "Cancelar"}
            </Button>
          )}
          {forward.map((t) => (
            <Button
              key={t}
              size={big ? "lg" : "sm"}
              variant={t === "READY" || t === "DELIVERED" ? "success" : "default"}
              className={cn(big && "flex-1")}
              disabled={busy}
              onClick={() => go(t)}
              data-testid={`action-${t}`}
            >
              {ACTION_LABEL[t]}
            </Button>
          ))}
        </footer>
      )}

      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{order.status === "PENDING" ? "Rechazar" : "Cancelar"} pedido #{order.order_number}</DialogTitle>
            <DialogDescription>El cliente verá el motivo en su móvil.</DialogDescription>
          </DialogHeader>
          <DialogBody className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
              {QUICK_REASONS.map((r) => (
                <button key={r} onClick={() => setReason(r)} className={cn("rounded-full border px-3 py-1 text-[13px]", reason === r && "border-zinc-900 bg-zinc-900 text-white")}>
                  {r}
                </button>
              ))}
            </div>
            <Textarea value={reason} onChange={(e) => setReason(e.target.value.slice(0, 200))} placeholder="Motivo" />
          </DialogBody>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCancelOpen(false)}>Volver</Button>
            <Button
              variant="destructive"
              disabled={busy || reason.trim().length < 3}
              onClick={async () => {
                if (await go("CANCELLED", reason.trim())) {
                  setCancelOpen(false);
                  setReason("");
                }
              }}
            >
              Confirmar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </article>
  );
}
