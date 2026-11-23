import QRCode from "qrcode";
import type { Metadata } from "next";
import { getServerSupabase } from "@/lib/supabase/server";
import { appBaseUrl } from "@/lib/app-url";
import { PrintButton } from "@/components/admin/print-button";

export const metadata: Metadata = { title: "Imprimir QR" };

export default async function PrintQrPage({ params, searchParams }: { params: Promise<{ rid: string }>; searchParams: Promise<{ table?: string }> }) {
  const { rid } = await params;
  const { table } = await searchParams;
  const supabase = await getServerSupabase();
  let q = supabase.from("tables").select("id, label, qr_token").eq("restaurant_id", rid).eq("active", true).order("sort_order").order("label");
  if (table) q = q.eq("id", table);
  const [{ data: tables }, { data: restaurant }] = await Promise.all([
    q,
    supabase.from("restaurants").select("name").eq("id", rid).single(),
  ]);
  const base = await appBaseUrl();
  const items = await Promise.all(
    (tables ?? []).map(async (t) => ({
      ...t,
      svg: await QRCode.toString(`${base}/t/${t.qr_token}`, { type: "svg", margin: 1, errorCorrectionLevel: "M" }),
    })),
  );

  return (
    <div>
      <div className="mb-4 flex items-center justify-between print:hidden">
        <p className="text-sm text-muted-foreground">{items.length} QR listos para imprimir. Recórtalos y colócalos en cada mesa.</p>
        <PrintButton />
      </div>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 print:grid-cols-3 print:gap-6">
        {items.map((t) => (
          <div key={t.id} className="flex break-inside-avoid flex-col items-center rounded-xl border bg-white p-5 text-center print:rounded-none print:border-dashed">
            <p className="text-xs uppercase tracking-wider text-zinc-500">{restaurant?.name}</p>
            <p className="mt-1 text-xl font-semibold">{t.label}</p>
            <div className="mt-3 w-full max-w-[200px]" dangerouslySetInnerHTML={{ __html: t.svg }} />
            <p className="mt-3 text-[13px] text-zinc-600">Escanea para ver la carta y pedir</p>
          </div>
        ))}
      </div>
    </div>
  );
}
