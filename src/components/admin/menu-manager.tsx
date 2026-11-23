"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { ImagePlus, Pencil, Plus, Trash2 } from "lucide-react";
import { categorySchema, productSchema } from "@/lib/domain/schemas";
import { ALLERGENS, ALLERGEN_NAME } from "@/lib/domain/types";
import { cn, centsToInput, formatMoney, storagePublicUrl } from "@/lib/utils";
import { uploadImage } from "@/lib/upload";
import {
  deleteCategoryAction, deleteProductAction, saveCategoryAction, saveProductAction, toggleProductAction,
} from "@/app/r/[rid]/admin/actions";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Field } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { NativeSelect } from "@/components/ui/select";
import { Confirm } from "@/components/ui/confirm";
import { Empty } from "@/components/ui/empty";
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { PageHeader } from "./page-header";

export interface AdminProduct {
  id: string;
  category_id: string;
  name: string;
  description: string | null;
  price_cents: number;
  image_path: string | null;
  available: boolean;
  active: boolean;
  sort_order: number;
  product_allergens: { allergen_code: string }[];
}
export interface AdminCategory {
  id: string;
  name: string;
  description: string | null;
  sort_order: number;
  active: boolean;
  products: AdminProduct[];
}

export function MenuManager({ restaurantId, categories }: { restaurantId: string; categories: AdminCategory[] }) {
  const router = useRouter();
  const [catDialog, setCatDialog] = useState<{ open: boolean; category?: AdminCategory }>({ open: false });
  const [prodDialog, setProdDialog] = useState<{ open: boolean; product?: AdminProduct; categoryId?: string }>({ open: false });
  const refresh = () => router.refresh();

  return (
    <>
      <PageHeader
        title="Carta"
        description="Categorías, productos, precios, fotos y alérgenos. Los cambios se ven al instante en la carta."
        actions={
          <>
            <Button variant="outline" onClick={() => setCatDialog({ open: true })}><Plus />Categoría</Button>
            <Button onClick={() => setProdDialog({ open: true })} disabled={categories.length === 0}><Plus />Producto</Button>
          </>
        }
      />

      {categories.length === 0 ? (
        <Empty title="Aún no hay categorías" description="Crea una categoría (p. ej. Bebidas) y añade productos.">
          <Button onClick={() => setCatDialog({ open: true })}><Plus />Crear categoría</Button>
        </Empty>
      ) : (
        <div className="space-y-6">
          {categories.map((c) => (
            <section key={c.id} className="rounded-xl border bg-card">
              <header className="flex items-center gap-3 border-b px-4 py-3">
                <div className="min-w-0 flex-1">
                  <h2 className="flex items-center gap-2 text-[15px] font-semibold">
                    {c.name}
                    {!c.active && <span className="rounded bg-zinc-100 px-1.5 py-0.5 text-[11px] font-medium text-zinc-600">Oculta</span>}
                  </h2>
                  {c.description && <p className="truncate text-xs text-muted-foreground">{c.description}</p>}
                </div>
                <Button size="sm" variant="ghost" onClick={() => setProdDialog({ open: true, categoryId: c.id })}><Plus />Producto</Button>
                <Button size="icon-sm" variant="ghost" onClick={() => setCatDialog({ open: true, category: c })} aria-label="Editar categoría"><Pencil /></Button>
                <Confirm
                  trigger={<Button size="icon-sm" variant="ghost" aria-label="Eliminar categoría"><Trash2 /></Button>}
                  title={`Eliminar «${c.name}»`}
                  description="Solo se puede eliminar si no tiene productos."
                  destructive
                  confirmLabel="Eliminar"
                  onConfirm={async () => {
                    const r = await deleteCategoryAction(restaurantId, c.id);
                    if (!r.ok) return void toast.error(r.error);
                    toast.success("Categoría eliminada");
                    refresh();
                  }}
                />
              </header>
              {c.products.length === 0 ? (
                <p className="px-4 py-6 text-center text-[13px] text-muted-foreground">Sin productos</p>
              ) : (
                <ul className="divide-y">
                  {c.products.map((p) => (
                    <li key={p.id} className="flex items-center gap-3 px-4 py-3">
                      {p.image_path ? (
                        <Image src={storagePublicUrl(p.image_path)!} alt="" width={44} height={44} className="size-11 rounded-lg object-cover" unoptimized />
                      ) : (
                        <div className="size-11 rounded-lg bg-muted" />
                      )}
                      <div className={cn("min-w-0 flex-1", !p.active && "opacity-50")}>
                        <p className="truncate text-sm font-medium">{p.name}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          <span className="tabular font-medium text-foreground">{formatMoney(p.price_cents)}</span>
                          {p.product_allergens.length > 0 && ` · ${p.product_allergens.map((a) => ALLERGEN_NAME[a.allergen_code]).join(", ")}`}
                        </p>
                      </div>
                      <label className="hidden items-center gap-2 text-xs text-muted-foreground sm:flex">
                        {p.available ? "Disponible" : "Agotado"}
                        <Switch
                          checked={p.available}
                          onCheckedChange={async (v) => {
                            const r = await toggleProductAction(restaurantId, p.id, "available", v);
                            if (!r.ok) toast.error(r.error);
                            refresh();
                          }}
                          aria-label="Disponible"
                          data-testid={`available-${p.name}`}
                        />
                      </label>
                      <Button size="icon-sm" variant="ghost" onClick={() => setProdDialog({ open: true, product: p })} aria-label="Editar"><Pencil /></Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ))}
        </div>
      )}

      <CategoryDialog
        restaurantId={restaurantId}
        state={catDialog}
        onClose={() => setCatDialog({ open: false })}
        onSaved={refresh}
        nextOrder={categories.length + 1}
      />
      <ProductDialog
        restaurantId={restaurantId}
        state={prodDialog}
        categories={categories}
        onClose={() => setProdDialog({ open: false })}
        onSaved={refresh}
      />
    </>
  );
}

function CategoryDialog({ restaurantId, state, onClose, onSaved, nextOrder }: {
  restaurantId: string;
  state: { open: boolean; category?: AdminCategory };
  onClose: () => void;
  onSaved: () => void;
  nextOrder: number;
}) {
  type V = z.input<typeof categorySchema>;
  const form = useForm<V>({ resolver: zodResolver(categorySchema) });
  useEffect(() => {
    if (state.open) {
      const c = state.category;
      form.reset({ name: c?.name ?? "", description: c?.description ?? "", sort_order: c?.sort_order ?? nextOrder, active: c?.active ?? true });
    }
  }, [state, form, nextOrder]);

  return (
    <Dialog open={state.open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <form
          onSubmit={form.handleSubmit(async (v) => {
            const r = await saveCategoryAction(restaurantId, state.category?.id ?? null, v);
            if (!r.ok) return void toast.error(r.error);
            toast.success("Categoría guardada");
            onSaved();
            onClose();
          })}
          className="flex min-h-0 flex-col"
        >
          <DialogHeader><DialogTitle>{state.category ? "Editar categoría" : "Nueva categoría"}</DialogTitle></DialogHeader>
          <DialogBody className="grid gap-4">
            <Field label="Nombre" htmlFor="cname" error={form.formState.errors.name?.message}><Input id="cname" {...form.register("name")} /></Field>
            <Field label="Descripción" htmlFor="cdesc" error={form.formState.errors.description?.message}><Input id="cdesc" {...form.register("description")} /></Field>
            <Field label="Orden" htmlFor="corder"><Input id="corder" type="number" inputMode="numeric" {...form.register("sort_order")} /></Field>
            <Controller control={form.control} name="active" render={({ field }) => (
              <label className="flex items-center justify-between text-sm">Visible en la carta <Switch checked={!!field.value} onCheckedChange={field.onChange} /></label>
            )} />
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
            <Button type="submit" disabled={form.formState.isSubmitting}>Guardar</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ProductDialog({ restaurantId, state, categories, onClose, onSaved }: {
  restaurantId: string;
  state: { open: boolean; product?: AdminProduct; categoryId?: string };
  categories: AdminCategory[];
  onClose: () => void;
  onSaved: () => void;
}) {
  return (
    <Dialog open={state.open} onOpenChange={(o) => !o && onClose()}>
      {state.open && <ProductForm restaurantId={restaurantId} product={state.product} categoryId={state.categoryId} categories={categories} onClose={onClose} onSaved={onSaved} />}
    </Dialog>
  );
}

function ProductForm({ restaurantId, product: p, categoryId, categories, onClose, onSaved }: {
  restaurantId: string;
  product?: AdminProduct;
  categoryId?: string;
  categories: AdminCategory[];
  onClose: () => void;
  onSaved: () => void;
}) {
  type V = z.input<typeof productSchema>;
  const form = useForm<V>({
    resolver: zodResolver(productSchema),
    defaultValues: {
      category_id: p?.category_id ?? categoryId ?? categories[0]?.id ?? "",
      name: p?.name ?? "",
      description: p?.description ?? "",
      price: p ? centsToInput(p.price_cents) : "",
      sort_order: p?.sort_order ?? 0,
      available: p?.available ?? true,
      active: p?.active ?? true,
      allergens: p?.product_allergens.map((a) => a.allergen_code) ?? [],
    },
  });
  const [imagePath, setImagePath] = useState<string | null | undefined>(undefined);
  const [uploading, setUploading] = useState(false);
  const currentImage = imagePath === undefined ? p?.image_path ?? null : imagePath;
  const errors = form.formState.errors;

  return (
      <DialogContent className="max-w-xl">
        <form
          className="flex min-h-0 flex-col"
          onSubmit={form.handleSubmit(async (v) => {
            const r = await saveProductAction(restaurantId, p?.id ?? null, v, imagePath);
            if (!r.ok) {
              if (r.fieldErrors?.price) form.setError("price", { message: r.fieldErrors.price[0] });
              return void toast.error(r.error);
            }
            toast.success("Producto guardado");
            onSaved();
            onClose();
          })}
        >
          <DialogHeader><DialogTitle>{p ? "Editar producto" : "Nuevo producto"}</DialogTitle></DialogHeader>
          <DialogBody className="grid gap-4">
            <div className="flex items-center gap-4">
              {currentImage ? (
                <Image src={storagePublicUrl(currentImage)!} alt="" width={72} height={72} className="size-18 rounded-xl object-cover" unoptimized />
              ) : (
                <div className="flex size-18 items-center justify-center rounded-xl bg-muted text-muted-foreground"><ImagePlus className="size-5" /></div>
              )}
              <div className="flex flex-col gap-1.5">
                <label className={cn("inline-flex h-8 cursor-pointer items-center rounded-lg border px-3 text-[13px] font-medium hover:bg-muted", uploading && "opacity-50")}>
                  {uploading ? "Subiendo…" : currentImage ? "Cambiar foto" : "Subir foto"}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    disabled={uploading}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (!file) return;
                      setUploading(true);
                      try {
                        setImagePath(await uploadImage(restaurantId, "products", file));
                      } catch (err) {
                        toast.error(err instanceof Error ? err.message : "Error al subir");
                      } finally {
                        setUploading(false);
                      }
                    }}
                  />
                </label>
                {currentImage && <button type="button" className="text-left text-xs text-muted-foreground hover:text-foreground" onClick={() => setImagePath(null)}>Quitar foto</button>}
                <p className="text-[11px] text-muted-foreground">JPG, PNG o WEBP · máx. 5 MB</p>
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Nombre" htmlFor="pname" error={errors.name?.message}><Input id="pname" {...form.register("name")} /></Field>
              <Field label="Categoría" htmlFor="pcat" error={errors.category_id?.message}>
                <NativeSelect id="pcat" {...form.register("category_id")}>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </NativeSelect>
              </Field>
            </div>
            <Field label="Descripción" htmlFor="pdesc" error={errors.description?.message}><Textarea id="pdesc" className="min-h-16" {...form.register("description")} /></Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Precio (€)" htmlFor="pprice" error={errors.price?.message}><Input id="pprice" inputMode="decimal" placeholder="12,50" {...form.register("price")} /></Field>
              <Field label="Orden" htmlFor="porder"><Input id="porder" type="number" inputMode="numeric" {...form.register("sort_order")} /></Field>
            </div>
            <div className="grid gap-3 rounded-xl border p-3">
              <Controller control={form.control} name="available" render={({ field }) => (
                <label className="flex items-center justify-between text-sm">Disponible <span className="text-xs text-muted-foreground">(si no, aparece como agotado)</span><Switch className="ml-auto" checked={!!field.value} onCheckedChange={field.onChange} /></label>
              )} />
              <Controller control={form.control} name="active" render={({ field }) => (
                <label className="flex items-center justify-between text-sm">Visible en la carta<Switch checked={!!field.value} onCheckedChange={field.onChange} /></label>
              )} />
            </div>
            <Controller control={form.control} name="allergens" render={({ field }) => (
              <fieldset>
                <legend className="mb-2 text-[13px] font-medium text-zinc-700">Alérgenos</legend>
                <div className="flex flex-wrap gap-1.5">
                  {ALLERGENS.map((a) => {
                    const on = field.value?.includes(a.code);
                    return (
                      <button
                        type="button"
                        key={a.code}
                        onClick={() => field.onChange(on ? field.value.filter((x: string) => x !== a.code) : [...(field.value ?? []), a.code])}
                        className={cn("rounded-full border px-2.5 py-1 text-[12px]", on ? "border-zinc-900 bg-zinc-900 text-white" : "hover:bg-muted")}
                        aria-pressed={on}
                      >
                        {a.name}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
            )} />
          </DialogBody>
          <DialogFooter className="sm:justify-between">
            {p ? (
              <Confirm
                trigger={<Button type="button" variant="ghost" className="text-rose-700 hover:bg-rose-50"><Trash2 />Eliminar</Button>}
                title={`Eliminar «${p.name}»`}
                description="Los pedidos anteriores conservan nombre y precio. Si solo quieres retirarlo, desactívalo."
                destructive
                confirmLabel="Eliminar"
                onConfirm={async () => {
                  const r = await deleteProductAction(restaurantId, p.id);
                  if (!r.ok) return void toast.error(r.error);
                  toast.success("Producto eliminado");
                  onSaved();
                  onClose();
                }}
              />
            ) : <span />}
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>
              <Button type="submit" disabled={form.formState.isSubmitting || uploading}>Guardar</Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
  );
}
