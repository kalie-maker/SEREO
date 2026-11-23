import { z } from "zod";

export const uuid = z.uuid();

export const qrTokenSchema = z.string().regex(/^[A-Za-z0-9_-]{24,64}$/, "QR no válido");

export const cartItemSchema = z.object({
  product_id: uuid,
  quantity: z.number().int().min(1).max(20),
  notes: z.string().trim().max(140).optional().nullable(),
});

/** Pedido del cliente. No se aceptan precios: el servidor los calcula. */
export const placeOrderSchema = z.object({
  idempotency_key: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
  items: z.array(cartItemSchema).min(1).max(30),
  note: z.string().trim().max(280).optional().nullable(),
}).strict();

export const serviceRequestSchema = z.object({
  type: z.enum(["CALL_WAITER", "BILL"]),
}).strict();

export const transitionSchema = z.object({
  orderId: uuid,
  to: z.enum(["ACCEPTED", "PREPARING", "READY", "DELIVERED", "CANCELLED"]),
  reason: z.string().trim().max(200).optional().nullable(),
});

export const paymentSchema = z.object({
  sessionId: uuid,
  amountCents: z.number().int().positive().max(10_000_000),
  method: z.enum(["CASH", "CARD_EXTERNAL", "OTHER"]),
  note: z.string().trim().max(140).optional().nullable(),
});

export const manualOrderSchema = z.object({
  tableId: uuid,
  idempotencyKey: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
  items: z.array(cartItemSchema).min(1).max(30),
  note: z.string().trim().max(280).optional().nullable(),
});

export const categorySchema = z.object({
  name: z.string().trim().min(1, "Obligatorio").max(60),
  description: z.string().trim().max(200).optional().or(z.literal("")),
  sort_order: z.coerce.number().int().min(0).max(9999),
  active: z.boolean(),
});

export const productSchema = z.object({
  category_id: uuid,
  name: z.string().trim().min(1, "Obligatorio").max(80),
  description: z.string().trim().max(400).optional().or(z.literal("")),
  price: z.string().trim().regex(/^\d{1,6}([.,]\d{1,2})?$/, "Precio no válido (p. ej. 12,50)"),
  sort_order: z.coerce.number().int().min(0).max(9999),
  available: z.boolean(),
  active: z.boolean(),
  allergens: z.array(z.string().regex(/^[a-z_]{2,30}$/)).max(14),
});

export const tableSchema = z.object({
  label: z.string().trim().min(1, "Obligatorio").max(40),
  number: z.union([z.coerce.number().int().min(0).max(9999), z.literal("").transform(() => null)]).nullable().optional(),
});

export const staffMemberSchema = z.object({
  email: z.email("Email no válido").max(254),
  password: z.string().min(10, "Mínimo 10 caracteres").max(72),
  display_name: z.string().trim().min(1, "Obligatorio").max(80),
  role: z.enum(["OWNER", "WAITER", "KITCHEN"]),
});

export const settingsSchema = z.object({
  name: z.string().trim().min(2, "Mínimo 2 caracteres").max(80),
  primary_color: z.string().regex(/^#[0-9a-fA-F]{6}$/, "Color hexadecimal, p. ej. #18181b"),
  ordering_enabled: z.boolean(),
  welcome_message: z.string().trim().max(200).optional().or(z.literal("")),
  max_pending_orders_per_session: z.coerce.number().int().min(1).max(50),
});

export const loginSchema = z.object({
  email: z.email("Email no válido"),
  password: z.string().min(1, "Obligatorio"),
});

export const registerSchema = z.object({
  email: z.email("Email no válido"),
  password: z.string().min(10, "Mínimo 10 caracteres").max(72),
});

export const createRestaurantSchema = z.object({
  name: z.string().trim().min(2, "Mínimo 2 caracteres").max(80),
  slug: z.string().trim().regex(/^[a-z0-9](?:[a-z0-9-]{1,46}[a-z0-9])$/, "Solo minúsculas, números y guiones (3-48)"),
});
