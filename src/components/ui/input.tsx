import * as React from "react";
import { cn } from "@/lib/utils";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, type, ...props }, ref) => (
    <input
      type={type}
      ref={ref}
      className={cn(
        "flex h-10 w-full rounded-lg border bg-card px-3 text-[15px] sm:text-sm shadow-xs outline-none transition placeholder:text-muted-foreground focus-visible:border-zinc-400 focus-visible:ring-2 focus-visible:ring-zinc-200 disabled:opacity-50 aria-invalid:border-rose-400",
        className,
      )}
      {...props}
    />
  ),
);
Input.displayName = "Input";

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn(
        "flex min-h-20 w-full rounded-lg border bg-card px-3 py-2 text-[15px] sm:text-sm shadow-xs outline-none transition placeholder:text-muted-foreground focus-visible:border-zinc-400 focus-visible:ring-2 focus-visible:ring-zinc-200 aria-invalid:border-rose-400",
        className,
      )}
      {...props}
    />
  ),
);
Textarea.displayName = "Textarea";
