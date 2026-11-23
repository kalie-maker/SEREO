"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";
import { getBrowserSupabase } from "@/lib/supabase/client";

export type LiveEvent = RealtimePostgresChangesPayload<Record<string, unknown>>;

/**
 * Carga datos y los recarga automáticamente cuando Supabase Realtime notifica
 * cambios en las tablas indicadas del restaurante. Las notificaciones respetan RLS.
 * Incluye recarga de seguridad periódica y al recuperar foco/conexión.
 */
export function useLiveData<T>(
  restaurantId: string,
  tables: string[],
  fetcher: () => Promise<T>,
  onEvent?: (e: LiveEvent) => void,
) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connected, setConnected] = useState(false);
  const fetcherRef = useRef(fetcher);
  const onEventRef = useRef(onEvent);
  useEffect(() => {
    fetcherRef.current = fetcher;
    onEventRef.current = onEvent;
  });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tablesKey = tables.join(",");

  const reload = useCallback(async () => {
    try {
      const d = await fetcherRef.current();
      setData(d);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error al cargar datos");
    }
  }, []);

  const scheduleReload = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(reload, 200);
  }, [reload]);

  useEffect(() => {
    const supabase = getBrowserSupabase();
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    (async () => {
      const { data: s } = await supabase.auth.getSession();
      if (s.session) supabase.realtime.setAuth(s.session.access_token);
      if (cancelled) return;
      channel = supabase.channel(`live:${restaurantId}:${tablesKey}:${Math.random().toString(36).slice(2)}`);
      for (const table of tablesKey.split(",")) {
        channel.on(
          "postgres_changes",
          { event: "*", schema: "public", table, filter: `restaurant_id=eq.${restaurantId}` },
          (payload) => {
            onEventRef.current?.(payload as LiveEvent);
            scheduleReload();
          },
        );
      }
      channel.subscribe((status) => {
        setConnected(status === "SUBSCRIBED");
        if (status === "SUBSCRIBED") scheduleReload();
      });
    })();

    reload();
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") reload();
    }, 45_000);
    const onFocus = () => reload();
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onFocus);

    return () => {
      cancelled = true;
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onFocus);
      if (timer.current) clearTimeout(timer.current);
      if (channel) supabase.removeChannel(channel);
    };
  }, [restaurantId, tablesKey, reload, scheduleReload]);

  return { data, error, connected, reload };
}
