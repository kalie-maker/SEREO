import type { MemberRole, OrderStatus } from "./types";

/**
 * Espejo de public.order_transition_allowed (la base de datos es la autoridad).
 * Se usa en la interfaz para mostrar solo las acciones permitidas.
 */
const TRANSITIONS: Record<string, MemberRole[]> = {
  "PENDING>ACCEPTED": ["OWNER", "WAITER"],
  "PENDING>CANCELLED": ["OWNER", "WAITER"],
  "ACCEPTED>PREPARING": ["OWNER", "KITCHEN"],
  "ACCEPTED>CANCELLED": ["OWNER", "WAITER"],
  "PREPARING>READY": ["OWNER", "KITCHEN"],
  "PREPARING>CANCELLED": ["OWNER", "WAITER"],
  "READY>DELIVERED": ["OWNER", "WAITER"],
};

export function canTransition(from: OrderStatus, to: OrderStatus, role: MemberRole | null | undefined): boolean {
  if (!role) return false;
  return TRANSITIONS[`${from}>${to}`]?.includes(role) ?? false;
}

export function allowedTargets(from: OrderStatus, role: MemberRole): OrderStatus[] {
  return (Object.keys(TRANSITIONS) as string[])
    .filter((k) => k.startsWith(`${from}>`) && TRANSITIONS[k].includes(role))
    .map((k) => k.split(">")[1] as OrderStatus);
}

export const ACTIVE_STATUSES: OrderStatus[] = ["PENDING", "ACCEPTED", "PREPARING", "READY"];

export const STATUS_LABEL: Record<OrderStatus, string> = {
  PENDING: "Pendiente",
  ACCEPTED: "Aceptado",
  PREPARING: "En preparación",
  READY: "Listo",
  DELIVERED: "Entregado",
  CANCELLED: "Cancelado",
};

export const STATUS_CUSTOMER_LABEL: Record<OrderStatus, string> = {
  PENDING: "Enviado · esperando confirmación",
  ACCEPTED: "Confirmado",
  PREPARING: "En cocina",
  READY: "Listo para servir",
  DELIVERED: "Servido",
  CANCELLED: "Cancelado",
};

/** Clases de color neutras por estado (punto + texto) */
export const STATUS_TONE: Record<OrderStatus, string> = {
  PENDING: "bg-amber-50 text-amber-800 ring-amber-200",
  ACCEPTED: "bg-sky-50 text-sky-800 ring-sky-200",
  PREPARING: "bg-violet-50 text-violet-800 ring-violet-200",
  READY: "bg-emerald-50 text-emerald-800 ring-emerald-200",
  DELIVERED: "bg-zinc-100 text-zinc-700 ring-zinc-200",
  CANCELLED: "bg-rose-50 text-rose-700 ring-rose-200",
};
