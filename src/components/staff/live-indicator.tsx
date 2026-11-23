"use client";
import { Volume2, VolumeX } from "lucide-react";
import { cn } from "@/lib/utils";

export function LiveIndicator({ connected }: { connected: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground" data-testid="live-indicator" data-connected={connected}>
      <span className={cn("size-2 rounded-full", connected ? "bg-emerald-500" : "bg-amber-500 animate-pulse")} />
      {connected ? "En directo" : "Conectando…"}
    </span>
  );
}

export function SoundToggle({ enabled, onToggle }: { enabled: boolean; onToggle: () => void }) {
  return (
    <button onClick={onToggle} className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs text-muted-foreground hover:bg-muted" aria-pressed={enabled}>
      {enabled ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5" />}
      {enabled ? "Sonido activado" : "Activar sonido"}
    </button>
  );
}
