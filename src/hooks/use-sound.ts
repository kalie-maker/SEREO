"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Aviso sonoro opcional (Web Audio). Requiere una interacción previa del usuario. */
export function useSoundAlert(storageKey: string) {
  const [enabled, setEnabled] = useState(false);
  const ctx = useRef<AudioContext | null>(null);

  useEffect(() => {
    try {
      // Sincroniza con localStorage tras la hidratación (no disponible en SSR)
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setEnabled(localStorage.getItem(storageKey) === "1");
    } catch {
      /* noop */
    }
  }, [storageKey]);

  const toggle = useCallback(() => {
    setEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(storageKey, next ? "1" : "0");
      } catch {
        /* noop */
      }
      if (next && !ctx.current) ctx.current = new AudioContext();
      ctx.current?.resume();
      return next;
    });
  }, [storageKey]);

  const play = useCallback(() => {
    if (!enabled) return;
    try {
      if (!ctx.current) ctx.current = new AudioContext();
      const ac = ctx.current;
      const t = ac.currentTime;
      [880, 1175].forEach((freq, i) => {
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.frequency.value = freq;
        osc.type = "sine";
        gain.gain.setValueAtTime(0.0001, t + i * 0.16);
        gain.gain.exponentialRampToValueAtTime(0.25, t + i * 0.16 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.16 + 0.14);
        osc.connect(gain).connect(ac.destination);
        osc.start(t + i * 0.16);
        osc.stop(t + i * 0.16 + 0.15);
      });
    } catch {
      /* noop */
    }
  }, [enabled]);

  return { enabled, toggle, play };
}
