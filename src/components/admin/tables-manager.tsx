"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { toast } from "sonner";
import { Download, Pencil, Plus, Printer, RefreshCw, Trash2 } from "lucide-react";
import { deleteTableAction, regenerateTokenAction, saveTableAction, setTableActiveAction } from "@/app/r/[rid]/admin/actions";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Confirm } from "@/components/ui/confirm";
import { Empty } from "@/components/ui/empty";
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PageHeader } from "./page-header";

interface T { id: string; label: string; number: number | null; qr_token: string; active: boolean; token_rotated_at: string | null }

function QrImage({ url, size = 96 }: { url: string; size?: number }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    QRCode.toDataURL(url, { margin: 1, width: size * 2 }).then(setSrc).catch(() => setSrc(null));
  }, [url, size]);
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img src={src} alt="Código QR" width={size} height={size} className="rounded-md" /> : <div style={{ width: size, height: size }} className="rounded-md bg-muted" />;
}

async function downloadQr(url: string, label: string, restaurant: string) {
  const canvas = document.createElement("canvas");
  const W = 1000, H = 1250;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, W, H);
  const qr = await QRCode.toDataURL(url, { margin: 1, width: 760, errorCorrectionLevel: "M" });
  const img = new Image();
  await new Promise((r) => { img.onload = r; img.src = qr; });
  ctx.fillStyle = "#71717a";
  ctx.textAlign = "center";
  ctx.font = "500 34px system-ui, sans-serif";
  ctx.fillText(restaurant.toUpperCase(), W / 2, 110);
  ctx.fillStyle = "#18181b";
  ctx.font = "600 72px system-ui, sans-serif";
  ctx.fillText(label, W / 2, 200);
  ctx.drawImage(img, 120, 260, 760, 760);
  ctx.fillStyle = "#52525b";
  ctx.font = "400 36px system-ui, sans-serif";
  ctx.fillText("Escanea para ver la carta y pedir", W / 2, 1110);
  const a = document.createElement("a");
  a.href = canvas.toDataURL("image/png");
  a.download = `qr-${label.toLowerCase().replace(/\s+/g, "-")}.png`;
  a.click();
}

export function TablesManager({ restaurantId, restaurantName, tables, baseUrl }: { restaurantId: string; restaurantName: string; tables: T[]; baseUrl: string }) {
  const router = useRouter();
  const [dialog, setDialog] = useState<{ open: boolean; table?: T }>({ open: false });
  const refresh = () => router.refresh();

  return (
    <>
      <PageHeader
        title="Mesas y QR"
        description="Cada mesa tiene un QR con un identificador opaco. Si un QR se filtra, regénéralo o desactívalo."
        actions={
          <>
            <Button variant="outline" asChild><Link href={`/r/${restaurantId}/admin/tables/print`}><Printer />Imprimir todos</Link></Button>
            <Button onClick={() => setDialog({ open: true })}><Plus />Mesa</Button>
          </>
        }
      />
      {tables.length === 0 ? (
        <Empty title="Sin mesas" description="Crea tus mesas para generar sus códigos QR."><Button onClick={() => setDialog({ open: true })}><Plus />Crear mesa</Button></Empty>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {tables.map((t) => {
            const url = `${baseUrl}/t/${t.qr_token}`;
            return (
              <div key={t.id} className={cn("flex gap-4 rounded-xl border bg-card p-4", !t.active && "opacity-60")} data-testid={`admin-table-${t.label}`}>
                <QrImage url={url} />
                <div className="flex min-w-0 flex-1 flex-col">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold">{t.label}</p>
                      <p className="text-xs text-muted-foreground">{t.active ? "QR activo" : "QR desactivado"}{t.number !== null && ` · nº ${t.number}`}</p>
                    </div>
                    <Switch
                      checked={t.active}
                      aria-label="QR activo"
                      onCheckedChange={async (v) => {
                        const r = await setTableActiveAction(restaurantId, t.id, v);
                        if (!r.ok) toast.error(r.error);
                        else toast.success(v ? "QR activado" : "QR desactivado");
                        refresh();
                      }}
                    />
                  </div>
                  <a href={url} target="_blank" rel="noreferrer" className="mt-1 truncate font-mono text-[11px] text-muted-foreground hover:text-foreground">/t/{t.qr_token.slice(0, 10)}…</a>
                  <div className="mt-auto flex flex-wrap gap-1 pt-2">
                    <Button size="icon-sm" variant="ghost" aria-label="Descargar PNG" title="Descargar PNG" onClick={() => downloadQr(url, t.label, restaurantName)}><Download /></Button>
                    <Button size="icon-sm" variant="ghost" aria-label="Imprimir" title="Imprimir" asChild><Link href={`/r/${restaurantId}/admin/tables/print?table=${t.id}`}><Printer /></Link></Button>
                    <Button size="icon-sm" variant="ghost" aria-label="Editar" title="Editar" onClick={() => setDialog({ open: true, table: t })}><Pencil /></Button>
                    <Confirm
                      trigger={<Button size="icon-sm" variant="ghost" aria-label="Regenerar QR" title="Regenerar QR"><RefreshCw /></Button>}
                      title={`Regenerar QR de ${t.label}`}
                      description="El QR actual dejará de funcionar inmediatamente. Tendrás que imprimir y colocar el nuevo."
                      confirmLabel="Regenerar"
                      onConfirm={async () => {
                        const r = await regenerateTokenAction(restaurantId, t.id);
                        if (!r.ok) return void toast.error(r.error);
                        toast.success("QR regenerado");
                        refresh();
                      }}
                    />
                    <Confirm
                      trigger={<Button size="icon-sm" variant="ghost" aria-label="Eliminar" title="Eliminar"><Trash2 /></Button>}
                      title={`Eliminar ${t.label}`}
                      description="Solo es posible si la mesa no tiene pedidos. Si los tiene, desactiva su QR."
                      destructive
                      confirmLabel="Eliminar"
                      onConfirm={async () => {
                        const r = await deleteTableAction(restaurantId, t.id);
                        if (!r.ok) return void toast.error(r.error);
                        toast.success("Mesa eliminada");
                        refresh();
                      }}
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <TableDialog restaurantId={restaurantId} state={dialog} onClose={() => setDialog({ open: false })} onSaved={refresh} />
    </>
  );
}

function TableDialog({ restaurantId, state, onClose, onSaved }: { restaurantId: string; state: { open: boolean; table?: T }; onClose: () => void; onSaved: () => void }) {
  return (
    <Dialog open={state.open} onOpenChange={(o) => !o && onClose()}>
      {state.open && <TableForm restaurantId={restaurantId} table={state.table} onClose={onClose} onSaved={onSaved} />}
    </Dialog>
  );
}

function TableForm({ restaurantId, table, onClose, onSaved }: { restaurantId: string; table?: T; onClose: () => void; onSaved: () => void }) {
  const [label, setLabel] = useState(table?.label ?? "");
  const [number, setNumber] = useState(table?.number?.toString() ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const state = { table };

  return (
      <DialogContent>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            const r = await saveTableAction(restaurantId, state.table?.id ?? null, { label, number: number === "" ? "" : Number(number) } as never);
            setBusy(false);
            if (!r.ok) return setError(r.fieldErrors?.label?.[0] ?? r.error);
            toast.success("Mesa guardada");
            onSaved();
            onClose();
          }}
        >
          <DialogHeader><DialogTitle>{state.table ? "Editar mesa" : "Nueva mesa"}</DialogTitle></DialogHeader>
          <DialogBody className="grid gap-4">
            <Field label="Nombre" htmlFor="tlabel"><Input id="tlabel" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Mesa 11, Terraza 2…" required maxLength={40} /></Field>
            <Field label="Número (opcional)" htmlFor="tnum" hint="Se usa para ordenar"><Input id="tnum" type="number" inputMode="numeric" min={0} max={9999} value={number} onChange={(e) => setNumber(e.target.value)} /></Field>
            {error && <p className="text-sm text-rose-700">{error}</p>}
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={busy || !label.trim()}>Guardar</Button>
          </DialogFooter>
        </form>
      </DialogContent>
  );
}
