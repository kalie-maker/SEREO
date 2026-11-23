"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import type { MemberRole } from "@/lib/domain/types";

export function StaffNav({ rid, role }: { rid: string; role: MemberRole }) {
  const pathname = usePathname();
  const items = [
    { href: `/r/${rid}/waiter`, label: "Sala", roles: ["OWNER", "WAITER"] },
    { href: `/r/${rid}/kitchen`, label: "Cocina", roles: ["OWNER", "WAITER", "KITCHEN"] },
    { href: `/r/${rid}/admin`, label: "Gestión", roles: ["OWNER"] },
  ].filter((i) => i.roles.includes(role));
  if (items.length <= 1) return null;
  return (
    <nav className="ml-2 flex gap-0.5 rounded-lg bg-muted p-0.5">
      {items.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          className={cn(
            "rounded-md px-3 py-1 text-[13px] font-medium transition",
            pathname.startsWith(i.href) ? "bg-card shadow-xs" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
