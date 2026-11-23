"use client";

import { useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { settingsSchema } from "@/lib/domain/schemas";
import { saveSettingsAction } from "@/app/r/[rid]/admin/actions";
import { uploadImage } from "@/lib/upload";
import { storagePublicUrl } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Card } from "@/components/ui/card";
import { PageHeader } from "./page-header";

export function SettingsForm({
  restaurantId, restaurant, settings,
}: {
  restaurantId: string;
  restaurant: { name: string; slug: string; logo_path: string | null };
  settings: { primary_color: string; ordering_enabled: boolean; welcome_message: string | null; max_pending_orders_per_session: number };
}) {
  const router = useRouter();
  const [logo, setLogo] = useState<string | null>(restaurant.logo_path);
  const [uploading, setUploading] = useState(false);
  type V = z.input<typeof settingsSchema>;
  const form = useForm<V>({
    resolver: zodResolver(settingsSchema),
    defaultValues: {
      name: restaurant.name,
      primary_color: settings.primary_color,
      ordering_enabled: settings.ordering_enabled,
      welcome_message: settings.welcome_message ?? "",
      max_pending_orders_per_session: settings.max_pending_orders_per_session,
    },
  });
  const e = form.formState.errors;
  const color = form.watch("primary_color");

  return (
    <form
      onSubmit={form.handleSubmit(async (v) => {
        const r = await saveSettingsAction(restaurantId, v, logo);
        if (!r.ok) return void toast.error(r.error);
        toast.success("Ajustes guardados");
        router.refresh();
      })}
    >
      <PageHeader title="Ajustes" description={`Identificador: ${restaurant.slug}`} actions={<Button type="submit" disabled={form.formState.isSubmitting || uploading}>Guardar cambios</Button>} />
      <div className="grid gap-5 lg:grid-cols-2">
        <Card className="grid gap-4 p-5">
          <h2 className="text-sm font-semibold">Marca</h2>
          <Field label="Nombre" htmlFor="name" error={e.name?.message}><Input id="name" {...form.register("name")} /></Field>
          <div className="flex items-center gap-4">
            {logo ? (
              <Image src={storagePublicUrl(logo)!} alt="Logotipo" width={56} height={56} className="size-14 rounded-xl object-cover ring-1 ring-zinc-200" unoptimized />
            ) : (
              <div className="flex size-14 items-center justify-center rounded-xl text-lg font-semibold text-white" style={{ background: color }}>{restaurant.name.slice(0, 1)}</div>
            )}
            <div className="flex flex-col gap-1">
              <label className="inline-flex h-8 cursor-pointer items-center rounded-lg border px-3 text-[13px] font-medium hover:bg-muted">
                {uploading ? "Subiendo…" : "Subir logotipo"}
                <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" disabled={uploading}
                  onChange={async (ev) => {
                    const f = ev.target.files?.[0];
                    ev.target.value = "";
                    if (!f) return;
                    setUploading(true);
                    try { setLogo(await uploadImage(restaurantId, "logo", f)); } catch (err) { toast.error(err instanceof Error ? err.message : "Error"); } finally { setUploading(false); }
                  }} />
              </label>
              {logo && <button type="button" className="text-left text-xs text-muted-foreground hover:text-foreground" onClick={() => setLogo(null)}>Quitar logotipo</button>}
            </div>
          </div>
          <Field label="Color principal" htmlFor="color" error={e.primary_color?.message} hint="Se usa en botones de la carta. Prefiere tonos oscuros y sobrios.">
            <div className="flex gap-2">
              <input type="color" value={/^#[0-9a-fA-F]{6}$/.test(color) ? color : "#18181b"} onChange={(ev) => form.setValue("primary_color", ev.target.value, { shouldDirty: true })} className="h-10 w-12 cursor-pointer rounded-lg border bg-card p-1" aria-label="Selector de color" />
              <Input id="color" {...form.register("primary_color")} className="font-mono" />
            </div>
          </Field>
        </Card>
        <Card className="grid content-start gap-4 p-5">
          <h2 className="text-sm font-semibold">Pedidos</h2>
          <Controller control={form.control} name="ordering_enabled" render={({ field }) => (
            <label className="flex items-start justify-between gap-4 text-sm">
              <span>Aceptar pedidos desde la carta<span className="block text-xs text-muted-foreground">Si lo desactivas, los clientes solo pueden consultar la carta y llamar al camarero.</span></span>
              <Switch checked={!!field.value} onCheckedChange={field.onChange} />
            </label>
          )} />
          <Field label="Pedidos sin confirmar por mesa (máx.)" htmlFor="maxp" error={e.max_pending_orders_per_session?.message} hint="Protección frente a abusos">
            <Input id="maxp" type="number" min={1} max={50} {...form.register("max_pending_orders_per_session")} />
          </Field>
          <Field label="Mensaje de bienvenida" htmlFor="welcome" error={e.welcome_message?.message}>
            <Textarea id="welcome" maxLength={200} {...form.register("welcome_message")} />
          </Field>
        </Card>
      </div>
    </form>
  );
}
