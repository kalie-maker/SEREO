import { cn } from "@/lib/utils";
import { STATUS_LABEL, STATUS_TONE } from "@/lib/domain/order-status";
import type { OrderStatus } from "@/lib/domain/types";

export function StatusBadge({ status, className, label }: { status: OrderStatus; className?: string; label?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset", STATUS_TONE[status], className)}>
      <span className="size-1.5 rounded-full bg-current opacity-70" />
      {label ?? STATUS_LABEL[status]}
    </span>
  );
}
