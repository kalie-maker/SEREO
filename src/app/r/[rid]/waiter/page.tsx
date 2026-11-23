import type { Metadata } from "next";
import { requireMember } from "@/lib/auth";
import { WaiterBoard } from "@/components/staff/waiter-board";

export const metadata: Metadata = { title: "Sala" };

export default async function WaiterPage({ params }: { params: Promise<{ rid: string }> }) {
  const { rid } = await params;
  const m = await requireMember(rid, ["OWNER", "WAITER"]);
  return <WaiterBoard restaurantId={rid} role={m.role} />;
}
