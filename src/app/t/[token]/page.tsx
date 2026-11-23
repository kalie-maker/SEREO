import type { Metadata } from "next";
import { getAdminSupabase } from "@/lib/supabase/admin";
import { qrTokenSchema } from "@/lib/domain/schemas";
import type { PublicMenu } from "@/lib/domain/types";
import { CustomerApp } from "@/components/customer/customer-app";

export const metadata: Metadata = { title: "Carta" };

async function loadMenu(token: string): Promise<PublicMenu | null> {
  if (!qrTokenSchema.safeParse(token).success) return null;
  const { data, error } = await getAdminSupabase().rpc("customer_get_menu", { p_qr_token: token });
  if (error) {
    if (!error.message.startsWith("QR_INVALID")) console.error("[menu]", error);
    return null;
  }
  return data as PublicMenu;
}

export default async function TablePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const menu = await loadMenu(token);

  if (!menu) {
    return (
      <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center px-6 text-center">
        <div className="mb-4 flex size-12 items-center justify-center rounded-full bg-muted text-xl">?</div>
        <h1 className="text-lg font-semibold">Código QR no válido</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Este código no existe o ha sido desactivado por el establecimiento. Pide ayuda al personal de sala.
        </p>
      </main>
    );
  }

  return <CustomerApp token={token} menu={menu} />;
}
