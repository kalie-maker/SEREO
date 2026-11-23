"use server";

import { getServerSupabase } from "@/lib/supabase/server";
import { loginSchema, registerSchema, createRestaurantSchema } from "@/lib/domain/schemas";
import { friendlyError } from "@/lib/domain/errors";
import { fail, type ActionResult } from "@/lib/action-result";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { headers } from "next/headers";

async function limited(name: string, max: number) {
  const ip = clientIp(await headers());
  return !rateLimit(`${name}:${ip}`, max, 5 * 60_000);
}

export async function loginAction(input: unknown): Promise<ActionResult> {
  if (await limited("login", 20)) return fail("Demasiados intentos. Espera unos minutos.");
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) return fail("Datos no válidos");
  const supabase = await getServerSupabase();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return fail("Email o contraseña incorrectos.");
  return { ok: true };
}

export async function registerAction(input: unknown): Promise<ActionResult<{ needsConfirmation: boolean }>> {
  if (await limited("register", 5)) return fail("Demasiados intentos. Espera unos minutos.");
  const parsed = registerSchema.safeParse(input);
  if (!parsed.success) return fail("Datos no válidos");
  const supabase = await getServerSupabase();
  const { data, error } = await supabase.auth.signUp(parsed.data);
  if (error) return fail(error.message.includes("registered") ? "Ese email ya está registrado." : "No se pudo crear la cuenta.");
  return { ok: true, data: { needsConfirmation: !data.session } };
}

export async function createRestaurantAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  const parsed = createRestaurantSchema.safeParse(input);
  if (!parsed.success) return fail("Datos no válidos", parsed.error.flatten().fieldErrors);
  const supabase = await getServerSupabase();
  const { data, error } = await supabase.rpc("create_restaurant", { p_name: parsed.data.name, p_slug: parsed.data.slug });
  if (error) return fail(friendlyError(error));
  return { ok: true, data: { id: data as string } };
}
