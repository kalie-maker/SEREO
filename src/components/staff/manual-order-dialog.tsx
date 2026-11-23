"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Minus, Plus, Search } from "lucide-react";
import { fetchMenuForStaff } from "@/lib/staff-queries";
import { manualOrderAction } from "@/app/r/[rid]/actions";
import { cn, formatMoney } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

type Menu = Awaited<ReturnType<typeof fetchMenuForStaff>>;

function key() {
  return crypto.randomUUID().replace(/-/g, "");
}

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  restaurantId: string;
  tableId: string;
  tableLabel: string;
  onCreated: () => void;
}

export function ManualOrderDialog(props: Props) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      {props.open && <ManualOrderContent {...props} />}
    </Dialog>
  );
}

function ManualOrderContent({ onOpenChange, restaurantId, tableId, tableLabel, onCreated }: Props) {
  const [menu, setMenu] = useState<Menu | null>(null);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [idem, setIdem] = useState(key);

  useEffect(() => {
    fetchMenuForStaff(restaurantId).then(setMenu).catch(() => toast.error("No se pudo cargar la carta"));
  }, [restaurantId]);

  const products = useMemo(() => menu?.flatMap((c) => c.products.filter((p) => p.active).map((p) => ({ ...p, category: c.name }))) ?? [], [menu]);
  const filtered = products.filter((p) => p.name.toLowerCase().includes(query.toLowerCase()));
  const total = products.reduce((s, p) => s + (qty[p.id] ?? 0) * p.price_cents, 0);
  const count = Object.values(qty).reduce((s, n) => s + n, 0);

  function change(id: string, d: number) {
    setQty((q) => ({ ...q, [id]: Math.max(0, Math.min(20, (q[id] ?? 0) + d)) }));
    setIdem(key());
  }

  return (
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Pedido manual · {tableLabel}</DialogTitle>
          <DialogDescription>Se envía directamente a cocina como aceptado.</DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar producto" className="pl-9" />
          </div>
          {!menu ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Cargando carta…</p>
          ) : (
            <ul className="divide-y">
              {filtered.map((p) => (
                <li key={p.id} className={cn("flex items-center gap-3 py-2", !p.available && "opacity-50")}>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{p.name}</p>
                    <p className="text-xs text-muted-foreground">{p.category} · {formatMoney(p.price_cents)}{!p.available && " · Agotado"}</p>
                  </div>
                  <div className="flex items-center gap-1">
                    <Button size="icon-sm" variant="outline" disabled={!qty[p.id]} onClick={() => change(p.id, -1)} aria-label="Restar"><Minus /></Button>
                    <span className="tabular w-6 text-center text-sm font-semibold">{qty[p.id] ?? 0}</span>
                    <Button size="icon-sm" variant="outline" disabled={!p.available} onClick={() => change(p.id, 1)} aria-label="Sumar"><Plus /></Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </DialogBody>
        <DialogFooter>
          <Button
            className="w-full"
            disabled={busy || count === 0}
            onClick={async () => {
              setBusy(true);
              const res = await manualOrderAction({
                tableId,
                idempotencyKey: idem,
                items: Object.entries(qty).filter(([, n]) => n > 0).map(([product_id, quantity]) => ({ product_id, quantity })),
              });
              setBusy(false);
              if (!res.ok) return void toast.error(res.error);
              toast.success(`Pedido #${res.data!.orderNumber} enviado a cocina`);
              onCreated();
              onOpenChange(false);
            }}
          >
            Enviar {count > 0 && `· ${count} uds. · ${formatMoney(total)}`}
          </Button>
        </DialogFooter>
      </DialogContent>
  );
}
