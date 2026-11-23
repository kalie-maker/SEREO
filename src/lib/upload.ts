"use client";

import { getBrowserSupabase } from "@/lib/supabase/client";

const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const MAX = 5 * 1024 * 1024;

/**
 * Sube una imagen al bucket restaurant-media dentro de la carpeta del restaurante.
 * Storage RLS solo permite escribir al OWNER en <restaurant_id>/...
 */
export async function uploadImage(restaurantId: string, folder: "products" | "logo", file: File): Promise<string> {
  const ext = TYPES[file.type];
  if (!ext) throw new Error("Formato no permitido. Usa JPG, PNG o WEBP.");
  if (file.size > MAX) throw new Error("La imagen supera 5 MB.");
  const path = `${restaurantId}/${folder}/${crypto.randomUUID()}.${ext}`;
  const { error } = await getBrowserSupabase().storage.from("restaurant-media").upload(path, file, {
    contentType: file.type,
    cacheControl: "31536000",
    upsert: false,
  });
  if (error) throw new Error("No se pudo subir la imagen.");
  return path;
}
