export type MemberRole = "OWNER" | "WAITER" | "KITCHEN";
export type OrderStatus = "PENDING" | "ACCEPTED" | "PREPARING" | "READY" | "DELIVERED" | "CANCELLED";
export type ServiceRequestType = "CALL_WAITER" | "BILL";
export type PaymentMethod = "CASH" | "CARD_EXTERNAL" | "OTHER";

export interface Membership {
  restaurant_id: string;
  role: MemberRole;
  restaurant: { id: string; name: string; slug: string; status: "ACTIVE" | "SUSPENDED"; logo_path: string | null; is_demo: boolean };
}

export interface MenuProduct {
  id: string;
  name: string;
  description: string | null;
  price_cents: number;
  image_path: string | null;
  available: boolean;
  allergens: string[];
}

export interface MenuCategory {
  id: string;
  name: string;
  description: string | null;
  products: MenuProduct[];
}

export interface PublicMenu {
  restaurant: {
    id: string;
    name: string;
    logo_path: string | null;
    primary_color: string;
    currency: string;
    ordering_enabled: boolean;
    welcome_message: string | null;
  };
  table: { id: string; label: string };
  categories: MenuCategory[];
}

export interface PublicSessionOrder {
  id: string;
  order_number: number;
  status: OrderStatus;
  total_cents: number;
  created_at: string;
  cancel_reason: string | null;
  items: { name: string; quantity: number; unit_price_cents: number; notes: string | null }[];
}

export interface PublicSession {
  session: { id: string; billed_cents: number; paid_cents: number; due_cents: number } | null;
  orders: PublicSessionOrder[];
  requests: { type: ServiceRequestType; created_at: string }[];
}

export interface StaffOrderItem {
  id: string;
  product_name: string;
  quantity: number;
  notes: string | null;
  unit_price_cents: number;
}

export interface StaffOrder {
  id: string;
  order_number: number;
  status: OrderStatus;
  source: "CUSTOMER" | "STAFF";
  table_id: string;
  table_session_id: string;
  customer_note: string | null;
  total_cents: number;
  item_count: number;
  cancel_reason: string | null;
  is_demo: boolean;
  created_at: string;
  accepted_at: string | null;
  preparing_at: string | null;
  ready_at: string | null;
  delivered_at: string | null;
  tables: { label: string } | null;
  order_items: StaffOrderItem[];
}

export const ALLERGENS: { code: string; name: string }[] = [
  { code: "gluten", name: "Gluten" },
  { code: "crustaceans", name: "Crustáceos" },
  { code: "eggs", name: "Huevos" },
  { code: "fish", name: "Pescado" },
  { code: "peanuts", name: "Cacahuetes" },
  { code: "soy", name: "Soja" },
  { code: "milk", name: "Lácteos" },
  { code: "nuts", name: "Frutos de cáscara" },
  { code: "celery", name: "Apio" },
  { code: "mustard", name: "Mostaza" },
  { code: "sesame", name: "Sésamo" },
  { code: "sulphites", name: "Sulfitos" },
  { code: "lupin", name: "Altramuces" },
  { code: "molluscs", name: "Moluscos" },
];

export const ALLERGEN_NAME: Record<string, string> = Object.fromEntries(ALLERGENS.map((a) => [a.code, a.name]));

export const ROLE_LABEL: Record<MemberRole, string> = {
  OWNER: "Propietario",
  WAITER: "Camarero",
  KITCHEN: "Cocina",
};

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  CASH: "Efectivo",
  CARD_EXTERNAL: "Tarjeta (TPV externo)",
  OTHER: "Otro",
};
