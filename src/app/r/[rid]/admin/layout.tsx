import { requireMember } from "@/lib/auth";
import { AdminNav } from "@/components/admin/admin-nav";

export default async function AdminLayout({ children, params }: { children: React.ReactNode; params: Promise<{ rid: string }> }) {
  const { rid } = await params;
  await requireMember(rid, ["OWNER"]);
  return (
    <div className="mx-auto max-w-6xl px-4 py-5">
      <AdminNav rid={rid} />
      <div className="mt-5">{children}</div>
    </div>
  );
}
