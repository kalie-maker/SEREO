import { requireMember } from "@/lib/auth";
import { ROLE_LABEL } from "@/lib/domain/types";
import { StaffNav } from "@/components/staff/staff-nav";
import { uuid } from "@/lib/domain/schemas";
import { notFound } from "next/navigation";

export default async function RestaurantLayout({ children, params }: { children: React.ReactNode; params: Promise<{ rid: string }> }) {
  const { rid } = await params;
  if (!uuid.safeParse(rid).success) notFound();
  const m = await requireMember(rid);

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-40 border-b bg-card/90 backdrop-blur-md print:hidden">
        <div className="mx-auto flex h-14 max-w-[1600px] items-center gap-3 px-4">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-zinc-900 text-[13px] font-semibold text-white">T</span>
            <span className="truncate text-sm font-semibold">{m.restaurant.name}</span>
            {m.restaurant.is_demo && <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-amber-800">Demo</span>}
          </div>
          <StaffNav rid={rid} role={m.role} />
          <div className="ml-auto flex items-center gap-3">
            <span className="hidden text-xs text-muted-foreground sm:inline">{ROLE_LABEL[m.role]}</span>
            <form action="/auth/signout" method="post">
              <button className="text-xs text-muted-foreground hover:text-foreground">Salir</button>
            </form>
          </div>
        </div>
      </header>
      {m.restaurant.status === "SUSPENDED" && (
        <div className="border-b border-rose-200 bg-rose-50 px-4 py-2 text-center text-sm text-rose-800">
          La cuenta de este restaurante está suspendida: los clientes no pueden hacer pedidos.
        </div>
      )}
      {children}
    </div>
  );
}
