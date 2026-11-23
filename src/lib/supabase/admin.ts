import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { assertPublicEnv, publicEnv } from "@/lib/env";

let admin: SupabaseClient | null = null;

/**
 * Cliente con service role. SOLO servidor. Omite RLS: usar únicamente para
 * invocar funciones `customer_*` (que validan el token QR internamente) y para
 * la gestión de usuarios de Auth tras verificar permisos del solicitante.
 */
export function getAdminSupabase(): SupabaseClient {
  if (admin) return admin;
  assertPublicEnv();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("Falta SUPABASE_SERVICE_ROLE_KEY en el entorno del servidor");
  admin = createClient(publicEnv.supabaseUrl, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return admin;
}
