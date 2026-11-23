import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { isPlatformAdmin, requireUser } from "@/lib/auth";
import { getServerSupabase } from "@/lib/supabase/server";
import { formatDateTime } from "@/lib/utils";
import { Logo } from "@/components/auth/auth-shell";
import { RestaurantStatusToggle } from "@/components/admin/restaurant-status-toggle";

export const metadata: Metadata = { title: "Plataforma" };

export default async function SuperadminPage() {
  await requireUser();
  if (!(await isPlatformAdmin())) redirect("/app");
  const supabase = await getServerSupabase();
  const { data, error } = await supabase.rpc("superadmin_list_restaurants");
  const rows = (data ?? []) as { id: string; name: string; slug: string; status: "ACTIVE" | "SUSPENDED"; is_demo: boolean; created_at: string; members: number; orders_30d: number }[];

  return (
    <main className="mx-auto max-w-5xl px-4 py-8">
      <div className="mb-6 flex items-center justify-between">
        <Logo />
        <a href="/app" className="text-sm text-muted-foreground hover:text-foreground">Volver</a>
      </div>
      <h1 className="text-xl font-semibold tracking-tight">Restaurantes registrados</h1>
      <p className="mt-1 text-sm text-muted-foreground">Gestión del estado de las cuentas. Por privacidad, el superadmin no accede a pedidos ni cartas.</p>
      {error ? (
        <p className="mt-6 text-sm text-rose-700">No se pudo cargar el listado.</p>
      ) : (
        <div className="mt-6 overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead className="border-b bg-muted/50 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 font-medium">Restaurante</th>
                <th className="px-4 py-2.5 font-medium">Alta</th>
                <th className="px-4 py-2.5 font-medium">Equipo</th>
                <th className="px-4 py-2.5 font-medium">Pedidos 30 d</th>
                <th className="px-4 py-2.5 font-medium">Estado</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="px-4 py-3"><p className="font-medium">{r.name}{r.is_demo && <span className="ml-1.5 rounded bg-amber-100 px-1 text-[10px] font-semibold text-amber-800">DEMO</span>}</p><p className="text-xs text-muted-foreground">{r.slug}</p></td>
                  <td className="px-4 py-3 text-muted-foreground">{formatDateTime(r.created_at)}</td>
                  <td className="tabular px-4 py-3">{r.members}</td>
                  <td className="tabular px-4 py-3">{r.orders_30d}</td>
                  <td className="px-4 py-3"><RestaurantStatusToggle id={r.id} status={r.status} name={r.name} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
