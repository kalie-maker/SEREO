import type { Metadata } from "next";
import { requireMember } from "@/lib/auth";
import { KitchenBoard } from "@/components/staff/kitchen-board";

export const metadata: Metadata = { title: "Cocina" };

export default async function KitchenPage({ params }: { params: Promise<{ rid: string }> }) {
  const { rid } = await params;
  const m = await requireMember(rid, ["OWNER", "WAITER", "KITCHEN"]);
  return <KitchenBoard restaurantId={rid} role={m.role} />;
}
