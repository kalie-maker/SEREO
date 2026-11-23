"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { toast } from "sonner";
import { BellRing, Minus, Plus, Receipt, ShoppingBag } from "lucide-react";
import type { MenuProduct, PublicMenu, PublicSession } from "@/lib/domain/types";
import { ALLERGEN_NAME } from "@/lib/domain/types";
import { STATUS_CUSTOMER_LABEL } from "@/lib/domain/order-status";
import { cn, formatMoney, formatTime, storagePublicUrl } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StatusBadge } from "@/components/ui/status-badge";
import { useCart } from "./use-cart";

type View = "menu" | "table";

export function CustomerApp({ token, menu }: { token: string; menu: PublicMenu }) {
  const cart = useCart(token);
  const [view, setView] = useState<View>("menu");
  const [selected, setSelected] = useState<MenuProduct | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [session, setSession] = useState<PublicSession | null>(null);
  const brand = menu.restaurant.primary_color || "#18181b";
  const logo = storagePublicUrl(menu.restaurant.logo_path);

  const refreshSession = useCallback(async () => {
    try {
      const res = await fetch(`/api/public/${token}/session`, { cache: "no-store" });
      if (res.ok) setSession(await res.json());
    } catch {
      /* sin conexión: se reintentará */
    }
  }, [token]);

  const hasActive = !!session?.orders.some((o) => ["PENDING", "ACCEPTED", "PREPARING", "READY"].includes(o.status));

  useEffect(() => {
    // Carga inicial y sondeo del estado de la mesa (sistema externo)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    refreshSession();
    const ms = view === "table" || hasActive ? 5000 : 20000;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") refreshSession();
    }, ms);
    return () => clearInterval(id);
  }, [refreshSession, view, hasActive]);

  return (
    <div className="mx-auto min-h-dvh max-w-xl bg-background pb-28" style={{ ["--brand" as string]: brand }}>
      {/* Cabecera */}
      <header className="sticky top-0 z-30 border-b bg-background/90 backdrop-blur-md">
        <div className="flex items-center gap-3 px-4 pt-3 pb-2">
          {logo ? (
            <Image src={logo} alt="" width={36} height={36} className="size-9 rounded-lg object-cover ring-1 ring-zinc-200" unoptimized />
          ) : (
            <div className="flex size-9 items-center justify-center rounded-lg text-sm font-semibold text-white" style={{ background: brand }}>
              {menu.restaurant.name.slice(0, 1)}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[15px] font-semibold leading-tight">{menu.restaurant.name}</h1>
            <p className="text-xs text-muted-foreground">{menu.table.label}</p>
          </div>
        </div>
        <div className="px-4 pb-2">
          <div className="grid grid-cols-2 rounded-lg bg-muted p-0.5 text-sm font-medium">
            {(["menu", "table"] as const).map((v) => (
              <button
                key={v}
                onClick={() => setView(v)}
                className={cn("relative rounded-md py-1.5 transition", view === v ? "bg-card shadow-xs" : "text-muted-foreground")}
              >
                {v === "menu" ? "Carta" : "Mi mesa"}
                {v === "table" && hasActive && <span className="absolute right-3 top-1/2 size-1.5 -translate-y-1/2 rounded-full bg-amber-500" />}
              </button>
            ))}
          </div>
        </div>
        {view === "menu" && <CategoryNav categories={menu.categories} />}
      </header>

      {view === "menu" ? (
        <MenuView menu={menu} onSelect={setSelected} />
      ) : (
        <TableView token={token} session={session} onRefresh={refreshSession} orderingEnabled={menu.restaurant.ordering_enabled} />
      )}

      {/* Barra inferior del carrito */}
      {cart.totals.count > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-30 mx-auto max-w-xl px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <button
            onClick={() => setCartOpen(true)}
            className="flex h-14 w-full items-center justify-between rounded-2xl px-5 text-white shadow-lg transition active:scale-[0.99]"
            style={{ background: brand }}
            data-testid="open-cart"
          >
            <span className="flex items-center gap-2 text-sm font-medium">
              <ShoppingBag className="size-4" />
              Ver pedido · {cart.totals.count}
            </span>
            <span className="tabular text-sm font-semibold">{formatMoney(cart.totals.cents)}</span>
          </button>
        </div>
      )}

      <ProductSheet
        product={selected}
        onClose={() => setSelected(null)}
        disabled={!menu.restaurant.ordering_enabled}
        onAdd={(p, q, n) => {
          cart.add(p, q, n);
          setSelected(null);
          toast.success(`${q} × ${p.name} añadido`);
        }}
      />

      <CartSheet
        open={cartOpen}
        onOpenChange={setCartOpen}
        token={token}
        cart={cart}
        brand={brand}
        onSent={() => {
          setCartOpen(false);
          setView("table");
          refreshSession();
        }}
      />
    </div>
  );
}

function CategoryNav({ categories }: { categories: PublicMenu["categories"] }) {
  const [active, setActive] = useState(categories[0]?.id);
  const navRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id.replace("cat-", ""));
      },
      { rootMargin: "-140px 0px -60% 0px" },
    );
    categories.forEach((c) => {
      const el = document.getElementById(`cat-${c.id}`);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, [categories]);

  useEffect(() => {
    const btn = navRef.current?.querySelector<HTMLElement>(`[data-cat="${active}"]`);
    btn?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [active]);

  return (
    <div ref={navRef} className="scrollbar-none flex gap-1.5 overflow-x-auto px-4 pb-2.5">
      {categories.map((c) => (
        <button
          key={c.id}
          data-cat={c.id}
          onClick={() => {
            const el = document.getElementById(`cat-${c.id}`);
            if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 130, behavior: "smooth" });
          }}
          className={cn(
            "shrink-0 rounded-full px-3 py-1 text-[13px] font-medium transition",
            active === c.id ? "bg-zinc-900 text-white" : "bg-muted text-zinc-600",
          )}
        >
          {c.name}
        </button>
      ))}
    </div>
  );
}

function MenuView({ menu, onSelect }: { menu: PublicMenu; onSelect: (p: MenuProduct) => void }) {
  if (menu.categories.length === 0) {
    return <p className="px-4 py-16 text-center text-sm text-muted-foreground">La carta aún no tiene productos.</p>;
  }
  return (
    <main className="px-4">
      {menu.restaurant.welcome_message && (
        <p className="mt-4 rounded-xl bg-muted px-4 py-3 text-[13px] text-zinc-600">{menu.restaurant.welcome_message}</p>
      )}
      {!menu.restaurant.ordering_enabled && (
        <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-[13px] text-amber-900">
          Ahora mismo no se aceptan pedidos desde la carta. Puedes consultarla o llamar al camarero.
        </p>
      )}
      {menu.categories.map((c) => (
        <section key={c.id} id={`cat-${c.id}`} className="pt-6">
          <h2 className="text-lg font-semibold tracking-tight">{c.name}</h2>
          {c.description && <p className="text-[13px] text-muted-foreground">{c.description}</p>}
          <ul className="mt-2 divide-y">
            {c.products.map((p) => (
              <li key={p.id}>
                <button
                  disabled={!p.available}
                  onClick={() => onSelect(p)}
                  className="flex w-full gap-3 py-3.5 text-left disabled:cursor-not-allowed"
                  data-testid={`product-${p.name}`}
                >
                  <div className={cn("min-w-0 flex-1", !p.available && "opacity-50")}>
                    <p className="text-[15px] font-medium leading-snug">{p.name}</p>
                    {p.description && <p className="mt-0.5 line-clamp-2 text-[13px] leading-snug text-muted-foreground">{p.description}</p>}
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="tabular text-[14px] font-semibold">{formatMoney(p.price_cents)}</span>
                      {!p.available && <span className="rounded bg-zinc-200 px-1.5 py-0.5 text-[11px] font-medium text-zinc-700">Agotado</span>}
                      {p.allergens.length > 0 && (
                        <span className="text-[11px] text-muted-foreground">{p.allergens.map((a) => ALLERGEN_NAME[a] ?? a).join(" · ")}</span>
                      )}
                    </div>
                  </div>
                  {p.image_path && (
                    <Image
                      src={storagePublicUrl(p.image_path)!}
                      alt=""
                      width={88}
                      height={88}
                      className={cn("size-[88px] shrink-0 rounded-xl object-cover", !p.available && "opacity-50 grayscale")}
                      unoptimized
                    />
                  )}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="py-8 text-center text-[11px] text-muted-foreground">
        Información de alérgenos facilitada por el establecimiento. Ante cualquier duda, consulta al personal.
      </p>
    </main>
  );
}

function Stepper({ value, onChange, min = 1 }: { value: number; onChange: (v: number) => void; min?: number }) {
  return (
    <div className="flex items-center rounded-full border bg-card">
      <button className="flex size-9 items-center justify-center disabled:opacity-30" onClick={() => onChange(value - 1)} disabled={value <= min} aria-label="Restar">
        <Minus className="size-4" />
      </button>
      <span className="tabular w-6 text-center text-sm font-semibold">{value}</span>
      <button className="flex size-9 items-center justify-center disabled:opacity-30" onClick={() => onChange(value + 1)} disabled={value >= 20} aria-label="Sumar">
        <Plus className="size-4" />
      </button>
    </div>
  );
}

function ProductSheet({ product, onClose, onAdd, disabled }: { product: MenuProduct | null; onClose: () => void; onAdd: (p: MenuProduct, q: number, notes: string) => void; disabled: boolean }) {
  if (!product) return null;
  return <ProductSheetInner key={product.id} product={product} onClose={onClose} onAdd={onAdd} disabled={disabled} />;
}

function ProductSheetInner({ product, onClose, onAdd, disabled }: { product: MenuProduct; onClose: () => void; onAdd: (p: MenuProduct, q: number, notes: string) => void; disabled: boolean }) {
  const [qty, setQty] = useState(1);
  const [notes, setNotes] = useState("");
  const img = storagePublicUrl(product.image_path);
  return (
    <Dialog open={!!product} onOpenChange={(o) => !o && onClose()}>
      <DialogContent side="bottom" aria-describedby={undefined}>
        {img && <Image src={img} alt="" width={640} height={360} className="h-48 w-full rounded-t-2xl object-cover" unoptimized />}
        <DialogHeader className="border-b-0 pb-0">
          <DialogTitle className="text-lg">{product.name}</DialogTitle>
          <p className="tabular text-[15px] font-semibold">{formatMoney(product.price_cents)}</p>
        </DialogHeader>
        <DialogBody className="space-y-4">
          {product.description && <p className="text-sm text-zinc-600">{product.description}</p>}
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Alérgenos</p>
            <p className="mt-1 text-sm">{product.allergens.length ? product.allergens.map((a) => ALLERGEN_NAME[a] ?? a).join(", ") : "Sin alérgenos declarados"}</p>
          </div>
          <div>
            <label htmlFor="notes" className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Observaciones</label>
            <Textarea id="notes" value={notes} onChange={(e) => setNotes(e.target.value.slice(0, 140))} placeholder="Ej.: sin cebolla, poco hecho…" className="mt-1 min-h-16" />
          </div>
        </DialogBody>
        <DialogFooter className="flex-row items-center justify-between gap-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Stepper value={qty} onChange={setQty} />
          <Button size="lg" className="flex-1" style={{ background: "var(--brand)" }} disabled={disabled} onClick={() => onAdd(product, qty, notes)} data-testid="add-to-cart">
            Añadir · <span className="tabular">{formatMoney(product.price_cents * qty)}</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CartSheet({
  open, onOpenChange, token, cart, brand, onSent,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  token: string;
  cart: ReturnType<typeof useCart>;
  brand: string;
  onSent: () => void;
}) {
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);

  async function send() {
    if (sending || cart.lines.length === 0) return;
    setSending(true);
    try {
      const res = await fetch(`/api/public/${token}/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idempotency_key: cart.idempotencyKey,
          items: cart.lines.map((l) => ({ product_id: l.product_id, quantity: l.quantity, notes: l.notes || null })),
          note: note.trim() || null,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error ?? "No se pudo enviar el pedido");
        return;
      }
      toast.success(`Pedido #${data.order_number} enviado`, { description: "El personal lo confirmará en breve." });
      cart.clear();
      setNote("");
      onSent();
    } catch {
      toast.error("Sin conexión. Revisa tu red y vuelve a intentarlo: no se duplicará el pedido.");
    } finally {
      setSending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent side="bottom">
        <DialogHeader>
          <DialogTitle>Tu pedido</DialogTitle>
          <DialogDescription>Revisa antes de enviar. El personal confirmará el pedido.</DialogDescription>
        </DialogHeader>
        <DialogBody>
          {cart.lines.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">El pedido está vacío.</p>
          ) : (
            <ul className="divide-y">
              {cart.lines.map((l) => (
                <li key={l.key} className="flex items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{l.name}</p>
                    {l.notes && <p className="text-xs text-muted-foreground">“{l.notes}”</p>}
                    <p className="tabular text-xs text-muted-foreground">{formatMoney(l.price_cents * l.quantity)}</p>
                  </div>
                  <Stepper value={l.quantity} min={0} onChange={(v) => cart.setQuantity(l.key, v)} />
                </li>
              ))}
            </ul>
          )}
          {cart.lines.length > 0 && (
            <Textarea value={note} onChange={(e) => setNote(e.target.value.slice(0, 280))} placeholder="Nota general para el pedido (opcional)" className="mt-3 min-h-14" />
          )}
        </DialogBody>
        <DialogFooter className="block space-y-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div className="flex items-center justify-between text-sm">
            <span className="text-muted-foreground">Total estimado</span>
            <span className="tabular text-base font-semibold">{formatMoney(cart.totals.cents)}</span>
          </div>
          <Button size="lg" className="w-full" style={{ background: brand }} disabled={sending || cart.lines.length === 0} onClick={send} data-testid="send-order">
            {sending ? "Enviando…" : "Enviar pedido"}
          </Button>
          <p className="text-center text-[11px] text-muted-foreground">El importe final lo calcula el establecimiento. El pago se realiza en el local.</p>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function TableView({ token, session, onRefresh, orderingEnabled }: { token: string; session: PublicSession | null; onRefresh: () => void; orderingEnabled: boolean }) {
  const [busy, setBusy] = useState<string | null>(null);
  const openTypes = useMemo(() => new Set(session?.requests.map((r) => r.type)), [session]);

  async function request(type: "CALL_WAITER" | "BILL") {
    setBusy(type);
    try {
      const res = await fetch(`/api/public/${token}/requests`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) toast.error(data.error ?? "No se pudo enviar la solicitud");
      else toast.success(type === "BILL" ? "Cuenta solicitada" : "Hemos avisado al camarero");
      onRefresh();
    } finally {
      setBusy(null);
    }
  }

  const s = session?.session;
  return (
    <main className="space-y-4 px-4 pt-4">
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" size="lg" className="h-14 flex-col gap-0.5" disabled={busy !== null || openTypes.has("CALL_WAITER")} onClick={() => request("CALL_WAITER")} data-testid="call-waiter">
          <span className="flex items-center gap-1.5"><BellRing />Llamar camarero</span>
          {openTypes.has("CALL_WAITER") && <span className="text-[11px] font-normal text-muted-foreground">Aviso enviado</span>}
        </Button>
        <Button variant="outline" size="lg" className="h-14 flex-col gap-0.5" disabled={busy !== null || openTypes.has("BILL") || !s || s.billed_cents === 0} onClick={() => request("BILL")} data-testid="request-bill">
          <span className="flex items-center gap-1.5"><Receipt />Pedir la cuenta</span>
          {openTypes.has("BILL") && <span className="text-[11px] font-normal text-muted-foreground">Cuenta solicitada</span>}
        </Button>
      </div>

      {s && (
        <div className="rounded-xl border bg-card p-4">
          <div className="grid grid-cols-3 text-center">
            <div>
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Total cuenta</p>
              <p className="tabular mt-0.5 font-semibold" data-testid="billed">{formatMoney(s.billed_cents)}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Pagado</p>
              <p className="tabular mt-0.5 font-semibold">{formatMoney(s.paid_cents)}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Pendiente</p>
              <p className="tabular mt-0.5 font-semibold">{formatMoney(s.due_cents)}</p>
            </div>
          </div>
          <p className="mt-3 text-center text-[11px] text-muted-foreground">Solo incluye pedidos confirmados por el personal. El pago se realiza en el local.</p>
        </div>
      )}

      <section>
        <h2 className="mb-2 text-sm font-semibold">Pedidos de la mesa</h2>
        {!session ? (
          <p className="py-6 text-center text-sm text-muted-foreground">Cargando…</p>
        ) : session.orders.length === 0 ? (
          <p className="rounded-xl border border-dashed py-8 text-center text-sm text-muted-foreground">
            {orderingEnabled ? "Aún no hay pedidos. Elige productos en la carta." : "Aún no hay pedidos."}
          </p>
        ) : (
          <ul className="space-y-2">
            {session.orders.map((o) => (
              <li key={o.id} className="rounded-xl border bg-card p-4" data-testid={`customer-order-${o.order_number}`}>
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold">Pedido #{o.order_number}</p>
                  <StatusBadge status={o.status} label={STATUS_CUSTOMER_LABEL[o.status]} />
                </div>
                <p className="text-xs text-muted-foreground">{formatTime(o.created_at)}</p>
                <ul className="mt-2 space-y-0.5 text-sm">
                  {o.items.map((i, idx) => (
                    <li key={idx} className="flex justify-between gap-2">
                      <span>{i.quantity} × {i.name}{i.notes && <span className="text-muted-foreground"> · {i.notes}</span>}</span>
                      <span className="tabular text-muted-foreground">{formatMoney(i.unit_price_cents * i.quantity)}</span>
                    </li>
                  ))}
                </ul>
                {o.status === "CANCELLED" && o.cancel_reason && <p className="mt-2 text-xs text-rose-700">Motivo: {o.cancel_reason}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
