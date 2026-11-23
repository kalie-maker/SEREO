import { describe, it, expect } from "vitest";
import { canTransition, allowedTargets } from "@/lib/domain/order-status";
import { formatMoney, parseMoneyToCents, slugify } from "@/lib/utils";
import { placeOrderSchema, qrTokenSchema } from "@/lib/domain/schemas";
import { friendlyError } from "@/lib/domain/errors";
import { rateLimit } from "@/lib/rate-limit";

describe("transiciones (espejo de la BD)", () => {
  it("respeta roles", () => {
    expect(canTransition("PENDING", "ACCEPTED", "WAITER")).toBe(true);
    expect(canTransition("PENDING", "ACCEPTED", "KITCHEN")).toBe(false);
    expect(canTransition("ACCEPTED", "PREPARING", "KITCHEN")).toBe(true);
    expect(canTransition("ACCEPTED", "PREPARING", "WAITER")).toBe(false);
    expect(canTransition("READY", "DELIVERED", "WAITER")).toBe(true);
    expect(canTransition("DELIVERED", "CANCELLED", "OWNER")).toBe(false);
    expect(canTransition("PENDING", "DELIVERED", "OWNER")).toBe(false);
    expect(allowedTargets("PENDING", "WAITER").sort()).toEqual(["ACCEPTED", "CANCELLED"]);
    expect(allowedTargets("PREPARING", "KITCHEN")).toEqual(["READY"]);
  });
});

describe("dinero", () => {
  it("parsea y formatea céntimos", () => {
    expect(parseMoneyToCents("12,50")).toBe(1250);
    expect(parseMoneyToCents("12.5")).toBe(1250);
    expect(parseMoneyToCents("0,99 €")).toBe(99);
    expect(parseMoneyToCents("1,999")).toBeNull();
    expect(parseMoneyToCents("-1")).toBeNull();
    expect(formatMoney(1450).replace(/\s/g, " ")).toBe("14,50 €");
  });
  it("slugify", () => {
    expect(slugify("Bar Ñandú & Cía")).toBe("bar-nandu-cia");
  });
});

describe("validación", () => {
  it("el pedido no admite precios ni campos extra", () => {
    const base = { idempotency_key: "abcdefgh12", items: [{ product_id: "6f1f7f2e-8f3b-4f7e-9d7a-2b1c3d4e5f60", quantity: 1 }] };
    expect(placeOrderSchema.safeParse(base).success).toBe(true);
    expect(placeOrderSchema.safeParse({ ...base, total_cents: 1 }).success).toBe(false);
    expect(placeOrderSchema.safeParse({ ...base, items: [{ ...base.items[0], quantity: 0 }] }).success).toBe(false);
    expect(placeOrderSchema.safeParse({ ...base, items: [] }).success).toBe(false);
  });
  it("token QR", () => {
    expect(qrTokenSchema.safeParse("A".repeat(32)).success).toBe(true);
    expect(qrTokenSchema.safeParse("../../etc").success).toBe(false);
  });
  it("traduce errores", () => {
    expect(friendlyError({ message: "RATE_LIMITED" })).toMatch(/Demasiadas/);
    expect(friendlyError({ message: "PRODUCT_UNAVAILABLE", details: "Lubina" })).toMatch(/Lubina/);
    expect(friendlyError({ message: "algo raro" })).toMatch(/error/);
  });
});

describe("rate limit en memoria", () => {
  it("bloquea al superar el límite y se recupera", () => {
    const k = `k${Math.random()}`;
    expect(rateLimit(k, 2, 1000, 0)).toBe(true);
    expect(rateLimit(k, 2, 1000, 10)).toBe(true);
    expect(rateLimit(k, 2, 1000, 20)).toBe(false);
    expect(rateLimit(k, 2, 1000, 1500)).toBe(true);
  });
});
