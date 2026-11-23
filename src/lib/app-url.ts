import "server-only";
import { headers } from "next/headers";

/**
 * URL base para los enlaces de los QR. Usa NEXT_PUBLIC_APP_URL si está definida
 * y no apunta a localhost; si no, la deriva de la petición (útil al probar en red local).
 */
export async function appBaseUrl(): Promise<string> {
  const env = process.env.NEXT_PUBLIC_APP_URL;
  if (env && !/localhost|127\.0\.0\.1/.test(env)) return env.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "http";
  return host ? `${proto}://${host}` : (env ?? "http://localhost:3000");
}
