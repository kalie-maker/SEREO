"use client";

import { createBrowserClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { assertPublicEnv, publicEnv } from "@/lib/env";

let client: SupabaseClient | null = null;

/** Cliente de navegador (personal autenticado). Sujeto a RLS. */
export function getBrowserSupabase(): SupabaseClient {
  if (client) return client;
  assertPublicEnv();
  client = createBrowserClient(publicEnv.supabaseUrl, publicEnv.supabaseAnonKey);
  return client;
}
