"use client";

import { useCallback, useMemo, useState } from "react";
import { toast } from "sonner";
import { BellRing, Plus, Receipt } from "lucide-react";
import type { MemberRole, PaymentMethod, StaffOrder } from "@/lib/domain/types";
import { PAYMENT_METHOD_LABEL } from "@/lib/domain/types";
import { fetchWaiterData, sessionTotals, type WaiterData } from "@/lib/staff-queries";
import { closeSessionAction, registerPaymentAction, resolveRequestAction } from "@/app/r/[rid]/actions";
import { useLiveData, type LiveEvent } from "@/hooks/use-live-data";
import { useSoundAlert } from "@/hooks/use-sound";
import { useNow } from "@/hooks/use-now";
import { cn, centsToInput, formatElapsed, formatMoney, parseMoneyToCents } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select";
import { Empty } from "@/components/ui/empty";
import { Confirm } from "@/components/ui/confirm";
import { Dialog, DialogBody, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { OrderCard } from "./order-card";
import { LiveIndicator, SoundToggle } from "./live-indicator";
import { ManualOrderDialog } from "./manual-order-dialog";

type Tab = "orders" | "tables";

export function WaiterBoard({ restaurantId, role }: { restaurantId: string; role: MemberRole }) {
  const now = useNow();
  const sound = useSoundAlert("tf_sound_waiter");
  const [tab, setTab] = useState<Tab>("orders");
  const [openTable, setOpenTable] = useState<string | null>(null);

  const onEvent = useCallback(
    (e: LiveEvent) => {
      const row = e.new as Record<string, unknown>;
      if (e.eventType === "INSERT" && e.table === "orders" && row.status === "PENDING") {
        sound.play();
        toast("Nuevo pedido", { description: `Pedido #${row.order_number}` });
      }
      if (e.eventType === "INSERT" && e.table === "service_requests") {
        sound.play();
        toast(row.type === "BILL" ? "Piden la cuenta" : "Llaman al camarero");
      }
      if (e.eventType === "UPDATE" && e.table === "orders" && row.status === "READY") {
        sound.play();
      }
    },
    [sound],
  );

  const { data, connected, reload, error } = useLiveData<WaiterData>(
    restaurantId,
    ["orders", "service_requests", "table_sessions", "payments"],
    () => fetchWaiterData(restaurantId),
    onEvent,
  );

  const tableLabel = useMemo(() => new Map(data?.tables.map((t) => [t.id, t.label])), [data]);
  const pending = data?.orders.filter((o) => o.status === "PENDING") ?? [];
  const ready = data?.orders.filter((o) => o.status === "READY") ?? [];
  const inKitchen = data?.orders.filter((o) => o.status === "ACCEPTED" || o.status === "PREPARING") ?? [];

  if (!data) {
    return <div className="p-8 text-center text-sm text-muted-foreground">{error ? `Error: ${error}` : "Cargando…"}</div>;
  }

  return (
    <div className="mx-auto max-w-[1600px] px-4 py-4">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="grid grid-cols-2 rounded-lg bg-muted p-0.5 text-[13px] font-medium lg:hidden">
          {(["orders", "tables"] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={cn("rounded-md px-4 py-1.5", tab === t ? "bg-card shadow-xs" : "text-muted-foreground")}>
              {t === "orders" ? `Pedidos${pending.length ? ` · ${pending.length}` : ""}` : "Mesas"}
            </button>
          ))}
        </div>
        <LiveIndicator connected={connected} />
        <div className="ml-auto"><SoundToggle enabled={sound.enabled} onToggle={sound.toggle} /></div>
      </div>

      {data.requests.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2" data-testid="requests">
          {data.requests.map((r) => (
            <div key={r.id} className="animate-attention flex items-center gap-3 rounded-xl border border-amber-300 bg-amber-50 py-2 pl-3 pr-2">
              {r.type === "BILL" ? <Receipt className="size-4 text-amber-800" /> : <BellRing className="size-4 text-amber-800" />}
              <div className="text-sm">
                <span className="font-semibold">{tableLabel.get(r.table_id)}</span>
                <span className="text-amber-900"> · {r.type === "BILL" ? "pide la cuenta" : "llama al camarero"}</span>
                <span className="ml-2 text-xs text-amber-700">{formatElapsed(r.created_at, now)}</span>
              </div>
              {r.type === "BILL" && (
                <Button size="sm" variant="outline" onClick={() => setOpenTable(r.table_id)}>Ver cuenta</Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                onClick={async () => {
                  const res = await resolveRequestAction(r.id);
                  if (!res.ok) toast.error(res.error);
                  reload();
                }}
              >
                Atendido
              </Button>
            </div>
          ))}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(340px,440px)_1fr]">
        {/* Columna de pedidos */}
        <section className={cn("space-y-6", tab !== "orders" && "hidden lg:block")}>
          <OrderGroup title="Nuevos" hint="Revisa y acepta para enviar a cocina" orders={pending} role={role} now={now} onChanged={reload} empty="No hay pedidos nuevos" />
          <OrderGroup title="Listos para servir" orders={ready} role={role} now={now} onChanged={reload} empty="Nada pendiente de servir" />
          <div>
            <h2 className="mb-2 text-sm font-semibold">En cocina <span className="font-normal text-muted-foreground">· {inKitchen.length}</span></h2>
            {inKitchen.length === 0 ? (
              <p className="text-[13px] text-muted-foreground">Sin pedidos en preparación.</p>
            ) : (
              <ul className="divide-y rounded-xl border bg-card">
                {inKitchen.map((o) => (
                  <li key={o.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                    <span className="min-w-0 truncate"><span className="font-medium">{o.tables?.label}</span> <span className="text-muted-foreground">#{o.order_number} · {o.item_count} uds.</span></span>
                    <span className="flex shrink-0 items-center gap-2">
                      <span className="text-xs text-muted-foreground">{o.status === "PREPARING" ? "Preparando" : "En cola"}</span>
                      <span className="tabular text-xs text-muted-foreground">{formatElapsed(o.accepted_at ?? o.created_at, now)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        {/* Mesas */}
        <section className={cn(tab !== "tables" && "hidden lg:block")}>
          <h2 className="mb-2 text-sm font-semibold">Mesas</h2>
          <TablesGrid data={data} now={now} onOpen={setOpenTable} />
        </section>
      </div>

      <TableDrawer
        restaurantId={restaurantId}
        tableId={openTable}
        data={data}
        role={role}
        now={now}
        onClose={() => setOpenTable(null)}
        onChanged={reload}
      />
    </div>
  );
}

function OrderGroup({ title, hint, orders, role, now, onChanged, empty }: { title: string; hint?: string; orders: StaffOrder[]; role: MemberRole; now: number; onChanged: () => void; empty: string }) {
  return (
    <div>
      <div className="mb-2 flex items-baseline justify-between">
        <h2 className="text-sm font-semibold">{title} <span className="font-normal text-muted-foreground">· {orders.length}</span></h2>
        {hint && orders.length > 0 && <span className="text-xs text-muted-foreground">{hint}</span>}
      </div>
      {orders.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-6 text-center text-[13px] text-muted-foreground">{empty}</p>
      ) : (
        <div className="space-y-3">
          {orders.map((o) => <OrderCard key={o.id} order={o} role={role} now={now} onChanged={onChanged} />)}
        </div>
      )}
    </div>
  );
}

function TablesGrid({ data, now, onOpen }: { data: WaiterData; now: number; onOpen: (id: string) => void }) {
  const sessionByTable = new Map(data.sessions.map((s) => [s.table_id, s]));
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5" data-testid="tables-grid">
      {data.tables.filter((t) => t.active).map((t) => {
        const s = sessionByTable.get(t.id);
        const orders = s ? data.orders.filter((o) => o.table_session_id === s.id) : [];
        const payments = s ? data.payments.filter((p) => p.table_session_id === s.id) : [];
        const totals = sessionTotals(orders, payments);
        const hasPending = orders.some((o) => o.status === "PENDING");
        const hasReady = orders.some((o) => o.status === "READY");
        const req = data.requests.filter((r) => r.table_id === t.id);
        const billReq = req.some((r) => r.type === "BILL");
        let state = "Libre";
        let tone = "text-muted-foreground";
        if (s) { state = "Ocupada"; tone = "text-zinc-700"; }
        if (hasReady) { state = "Para servir"; tone = "text-emerald-700"; }
        if (hasPending) { state = "Pedido nuevo"; tone = "text-amber-700"; }
        if (billReq) { state = "Pide la cuenta"; tone = "text-amber-700"; }
        return (
          <button
            key={t.id}
            onClick={() => onOpen(t.id)}
            className={cn(
              "flex h-28 flex-col justify-between rounded-xl border bg-card p-3 text-left shadow-xs transition hover:border-zinc-300",
              !s && "bg-zinc-50 shadow-none",
              (hasPending || billReq || req.length > 0) && "border-amber-300 ring-1 ring-amber-200",
            )}
            data-testid={`table-${t.label}`}
          >
            <div className="flex items-start justify-between">
              <span className="text-[15px] font-semibold">{t.label}</span>
              {s && <span className="tabular text-[11px] text-muted-foreground">{formatElapsed(s.opened_at, now)}</span>}
            </div>
            <div>
              <p className={cn("text-xs font-medium", tone)}>{state}</p>
              {s && (totals.billed === 0 && hasPending ? (
                <p className="tabular text-sm text-muted-foreground">Por confirmar {formatMoney(orders.filter((o) => o.status === "PENDING").reduce((a, o) => a + o.total_cents, 0))}</p>
              ) : (
                <p className="tabular text-sm font-semibold">{formatMoney(totals.billed)}{totals.paid > 0 && <span className="ml-1 text-xs font-normal text-muted-foreground">· pend. {formatMoney(totals.due)}</span>}</p>
              ))}
            </div>
          </button>
        );
      })}
    </div>
  );
}

function TableDrawer({
  restaurantId, tableId, data, role, now, onClose, onChanged,
}: {
  restaurantId: string;
  tableId: string | null;
  data: WaiterData;
  role: MemberRole;
  now: number;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [manualOpen, setManualOpen] = useState(false);
  const table = data.tables.find((t) => t.id === tableId);
  const session = data.sessions.find((s) => s.table_id === tableId);
  const orders = session ? data.orders.filter((o) => o.table_session_id === session.id).slice().reverse() : [];
  const payments = session ? data.payments.filter((p) => p.table_session_id === session.id) : [];
  const totals = sessionTotals(orders, payments);
  const unresolved = orders.filter((o) => ["PENDING", "ACCEPTED", "PREPARING", "READY"].includes(o.status)).length;

  return (
    <Dialog open={!!tableId} onOpenChange={(o) => !o && onClose()}>
      <DialogContent side="right" data-testid="table-drawer">
        <DialogHeader>
          <DialogTitle>{table?.label}</DialogTitle>
          <DialogDescription>{session ? `Cuenta abierta · ${formatElapsed(session.opened_at, now)}` : "Sin cuenta abierta"}</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-5">
          <Button variant="outline" className="w-full" onClick={() => setManualOpen(true)} data-testid="manual-order">
            <Plus /> Añadir pedido manual
          </Button>

          {session && (
            <>
              <div className="grid grid-cols-3 divide-x rounded-xl border bg-card text-center">
                <Stat label="Solicitado" value={totals.billed} testId="drawer-billed" />
                <Stat label="Cobrado" value={totals.paid} testId="drawer-paid" />
                <Stat label="Pendiente" value={totals.due} strong testId="drawer-due" />
              </div>

              <PaymentForm sessionId={session.id} due={totals.due} onDone={onChanged} />

              {payments.length > 0 && (
                <div>
                  <h3 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">Cobros registrados</h3>
                  <ul className="divide-y rounded-xl border bg-card text-sm">
                    {payments.map((p) => (
                      <li key={p.id} className="flex justify-between px-3 py-2">
                        <span>{PAYMENT_METHOD_LABEL[p.method as PaymentMethod] ?? p.method}</span>
                        <span className="tabular font-medium">{formatMoney(p.amount_cents)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <Confirm
                trigger={
                  <Button className="w-full" variant={totals.due === 0 && unresolved === 0 ? "default" : "outline"} disabled={unresolved > 0 || totals.due > 0} data-testid="close-table">
                    Cerrar mesa
                  </Button>
                }
                title={`Cerrar ${table?.label}`}
                description="La cuenta quedará cerrada y la mesa libre para nuevos clientes."
                confirmLabel="Cerrar mesa"
                onConfirm={async () => {
                  const res = await closeSessionAction(session.id);
                  if (!res.ok) return void toast.error(res.error);
                  toast.success("Mesa cerrada");
                  onChanged();
                  onClose();
                }}
              />
              {(unresolved > 0 || totals.due > 0) && (
                <p className="-mt-3 text-center text-xs text-muted-foreground">
                  {unresolved > 0 ? `${unresolved} pedido(s) sin entregar o revisar.` : "Registra el cobro pendiente para cerrar."}
                </p>
              )}

              <div className="space-y-3">
                <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Pedidos</h3>
                {orders.map((o) => <OrderCard key={o.id} order={o} role={role} now={now} onChanged={onChanged} />)}
              </div>
            </>
          )}
          {!session && <Empty title="Mesa libre" description="Se abrirá una cuenta automáticamente con el primer pedido." />}
        </DialogBody>
        {table && (
          <ManualOrderDialog
            open={manualOpen}
            onOpenChange={setManualOpen}
            restaurantId={restaurantId}
            tableId={table.id}
            tableLabel={table.label}
            onCreated={onChanged}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Stat({ label, value, strong, testId }: { label: string; value: number; strong?: boolean; testId?: string }) {
  return (
    <div className="px-2 py-3">
      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className={cn("tabular mt-0.5 text-[15px]", strong ? "font-bold" : "font-semibold")} data-testid={testId}>{formatMoney(value)}</p>
    </div>
  );
}

function PaymentForm({ sessionId, due, onDone }: { sessionId: string; due: number; onDone: () => void }) {
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("CASH");
  const [busy, setBusy] = useState(false);
  if (due === 0) return null;
  const cents = amount ? parseMoneyToCents(amount) : due;

  return (
    <form
      className="rounded-xl border bg-muted/40 p-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!cents || cents <= 0) return void toast.error("Importe no válido");
        if (cents > due) return void toast.error("El importe supera lo pendiente");
        setBusy(true);
        const res = await registerPaymentAction({ sessionId, amountCents: cents, method });
        setBusy(false);
        if (!res.ok) return void toast.error(res.error);
        toast.success(`Cobro de ${formatMoney(cents)} registrado`);
        setAmount("");
        onDone();
      }}
    >
      <p className="mb-2 text-xs font-medium text-zinc-700">Registrar cobro realizado fuera de la app</p>
      <div className="grid grid-cols-[1fr_1fr] gap-2">
        <Input inputMode="decimal" placeholder={centsToInput(due)} value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Importe" data-testid="payment-amount" />
        <NativeSelect value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)} aria-label="Método">
          {Object.entries(PAYMENT_METHOD_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </NativeSelect>
      </div>
      <Button type="submit" className="mt-2 w-full" disabled={busy} data-testid="register-payment">
        Registrar {formatMoney(cents ?? 0)}
      </Button>
      <p className="mt-1.5 text-[11px] text-muted-foreground">TableFlow no procesa pagos ni emite facturas: registra aquí el cobro ya confirmado en caja o TPV.</p>
    </form>
  );
}
