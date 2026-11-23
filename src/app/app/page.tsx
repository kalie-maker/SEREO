import Link from "next/link";
import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { getMemberships, homeFor, isPlatformAdmin, requireUser } from "@/lib/auth";
import { ROLE_LABEL } from "@/lib/domain/types";
import { Logo } from "@/components/auth/auth-shell";
import { CreateRestaurantForm } from "@/components/auth/create-restaurant-form";
import { Badge } from "@/components/ui/badge";

export const metadata: Metadata = { title: "Inicio" };

export default async function AppHome() {
  const user = await requireUser();
  const [memberships, superadmin] = await Promise.all([getMemberships(), isPlatformAdmin()]);

  if (memberships.length === 1 && !superadmin) redirect(homeFor(memberships[0]));

  return (
    <main className="mx-auto max-w-lg px-4 py-10">
      <div className="mb-8 flex items-center justify-between">
        <Logo />
        <form action="/auth/signout" method="post">
          <button className="text-sm text-muted-foreground hover:text-foreground">Salir</button>
        </form>
      </div>
      <p className="text-sm text-muted-foreground">{user.email}</p>

      {superadmin && (
        <Link href="/superadmin" className="mt-4 flex items-center justify-between rounded-xl border bg-card p-4 hover:bg-muted">
          <span className="text-sm font-medium">Panel de plataforma</span>
          <Badge>Superadmin</Badge>
        </Link>
      )}

      {memberships.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-2 text-sm font-semibold">Tus restaurantes</h2>
          <ul className="divide-y rounded-xl border bg-card">
            {memberships.map((m) => (
              <li key={m.restaurant_id}>
                <Link href={homeFor(m)} className="flex items-center justify-between p-4 hover:bg-muted">
                  <span className="text-sm font-medium">{m.restaurant.name}</span>
                  <span className="flex gap-1.5">
                    {m.restaurant.status === "SUSPENDED" && <Badge className="bg-rose-50 text-rose-700 ring-rose-200">Suspendido</Badge>}
                    <Badge>{ROLE_LABEL[m.role]}</Badge>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-8 rounded-2xl border bg-card p-5">
        <h2 className="text-[15px] font-semibold">{memberships.length ? "Añadir otro restaurante" : "Da de alta tu restaurante"}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {memberships.length ? "Serás su propietario." : "Si eres camarero o cocina, pide al propietario que te dé de alta desde su panel."}
        </p>
        <div className="mt-4"><CreateRestaurantForm /></div>
      </section>
    </main>
  );
}
