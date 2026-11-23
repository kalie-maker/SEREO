"use client";

import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { setRestaurantStatusAction } from "@/app/superadmin/actions";
import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/ui/confirm";

export function RestaurantStatusToggle({ id, status, name }: { id: string; status: "ACTIVE" | "SUSPENDED"; name: string }) {
  const router = useRouter();
  const next = status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
  return (
    <div className="flex items-center gap-2">
      <span className={status === "ACTIVE" ? "text-emerald-700" : "text-rose-700"}>{status === "ACTIVE" ? "Activo" : "Suspendido"}</span>
      <Confirm
        trigger={<Button size="sm" variant="outline">{status === "ACTIVE" ? "Suspender" : "Reactivar"}</Button>}
        title={`${status === "ACTIVE" ? "Suspender" : "Reactivar"} ${name}`}
        description={status === "ACTIVE" ? "Sus clientes no podrán abrir la carta ni hacer pedidos." : "El restaurante volverá a operar con normalidad."}
        destructive={status === "ACTIVE"}
        onConfirm={async () => {
          const r = await setRestaurantStatusAction(id, next);
          if (!r.ok) return void toast.error(r.error);
          toast.success("Estado actualizado");
          router.refresh();
        }}
      />
    </div>
  );
}
