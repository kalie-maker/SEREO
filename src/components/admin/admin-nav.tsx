"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

export function AdminNav({ rid }: { rid: string }) {
  const pathname = usePathname();
  const base = `/r/${rid}/admin`;
  const items = [
    { href: base, label: "Resumen", exact: true },
    { href: `${base}/orders`, label: "Pedidos" },
    { href: `${base}/menu`, label: "Carta" },
    { href: `${base}/tables`, label: "Mesas y QR" },
    { href: `${base}/staff`, label: "Equipo" },
    { href: `${base}/settings`, label: "Ajustes" },
  ];
  return (
    <nav className="scrollbar-none -mx-4 flex gap-1 overflow-x-auto border-b px-4 print:hidden">
      {items.map((i) => {
        const active = i.exact ? pathname === i.href : pathname.startsWith(i.href);
        return (
          <Link
            key={i.href}
            href={i.href}
            className={cn(
              "-mb-px shrink-0 border-b-2 px-3 py-2.5 text-[13px] font-medium transition",
              active ? "border-zinc-900 text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {i.label}
          </Link>
        );
      })}
    </nav>
  );
}
