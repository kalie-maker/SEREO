"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { staffMemberSchema } from "@/lib/domain/schemas";
import { ROLE_LABEL, type MemberRole } from "@/lib/domain/types";
import { addStaffAction, updateMemberAction } from "@/app/r/[rid]/admin/actions";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PageHeader } from "./page-header";

interface Member { id: string; user_id: string; role: MemberRole; email: string | null; display_name: string | null; active: boolean }

export function StaffManager({ restaurantId, members, currentUserId }: { restaurantId: string; members: Member[]; currentUserId: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  async function update(m: Member, role: MemberRole, active: boolean) {
    const r = await updateMemberAction(restaurantId, m.id, role, active);
    if (!r.ok) toast.error(r.error);
    else toast.success("Equipo actualizado");
    router.refresh();
  }

  return (
    <>
      <PageHeader
        title="Equipo"
        description="Cada persona accede con su propio usuario. Los permisos se aplican en el servidor según su rol."
        actions={<Button onClick={() => setOpen(true)}><Plus />Añadir persona</Button>}
      />
      <div className="overflow-hidden rounded-xl border bg-card">
        <ul className="divide-y">
          {members.map((m) => (
            <li key={m.id} className={cn("flex flex-wrap items-center gap-3 px-4 py-3", !m.active && "opacity-60")}>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{m.display_name ?? m.email}{m.user_id === currentUserId && <span className="text-muted-foreground"> (tú)</span>}</p>
                <p className="truncate text-xs text-muted-foreground">{m.email}</p>
              </div>
              <div className="w-36">
                <NativeSelect value={m.role} onChange={(e) => update(m, e.target.value as MemberRole, m.active)} aria-label="Rol" className="h-8 text-[13px]">
                  {(Object.keys(ROLE_LABEL) as MemberRole[]).map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                </NativeSelect>
              </div>
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                {m.active ? "Activo" : "Sin acceso"}
                <Switch checked={m.active} onCheckedChange={(v) => update(m, m.role, v)} aria-label="Acceso" />
              </label>
            </li>
          ))}
        </ul>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        Propietario: todo. Camarero: sala, pedidos, solicitudes y cobros. Cocina: comandas y su preparación.
      </p>
      <AddStaffDialog restaurantId={restaurantId} open={open} onOpenChange={setOpen} onSaved={() => router.refresh()} />
    </>
  );
}

function AddStaffDialog({ restaurantId, open, onOpenChange, onSaved }: { restaurantId: string; open: boolean; onOpenChange: (o: boolean) => void; onSaved: () => void }) {
  type V = z.infer<typeof staffMemberSchema>;
  const form = useForm<V>({ resolver: zodResolver(staffMemberSchema), defaultValues: { email: "", password: "", display_name: "", role: "WAITER" } });
  const e = form.formState.errors;
  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) form.reset(); }}>
      <DialogContent>
        <form
          onSubmit={form.handleSubmit(async (v) => {
            const r = await addStaffAction(restaurantId, v);
            if (!r.ok) return void toast.error(r.error);
            toast.success("Persona añadida. Comparte con ella su email y contraseña inicial.");
            form.reset();
            onSaved();
            onOpenChange(false);
          })}
        >
          <DialogHeader>
            <DialogTitle>Añadir persona al equipo</DialogTitle>
            <DialogDescription>Se crea su usuario con una contraseña inicial. Si el email ya existe, se le da acceso con su contraseña actual.</DialogDescription>
          </DialogHeader>
          <DialogBody className="grid gap-4">
            <Field label="Nombre" htmlFor="sname" error={e.display_name?.message}><Input id="sname" {...form.register("display_name")} /></Field>
            <Field label="Email" htmlFor="semail" error={e.email?.message}><Input id="semail" type="email" autoComplete="off" {...form.register("email")} /></Field>
            <Field label="Contraseña inicial" htmlFor="spass" error={e.password?.message} hint="Mínimo 10 caracteres"><Input id="spass" type="text" autoComplete="new-password" {...form.register("password")} /></Field>
            <Field label="Rol" htmlFor="srole">
              <NativeSelect id="srole" {...form.register("role")}>
                <option value="WAITER">Camarero</option>
                <option value="KITCHEN">Cocina</option>
                <option value="OWNER">Propietario</option>
              </NativeSelect>
            </Field>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
            <Button type="submit" disabled={form.formState.isSubmitting}>Añadir</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
